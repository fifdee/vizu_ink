import logging
import signal
from threading import Event

from django.core.management.base import BaseCommand, CommandError
from django.db import InterfaceError, OperationalError, close_old_connections, connections

from apps.commerce.etsy import configured
from apps.commerce.jobs import process_next_job
from apps.commerce.storage import storage_ready

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Process durable Etsy upload and AI suggestion jobs.'

    def add_arguments(self, parser):
        parser.add_argument('--once', action='store_true', help='Process one queued job and exit.')

    def handle(self, *args, **options):
        if not configured() or not storage_ready():
            raise CommandError('Configure Etsy credentials and private product storage before starting the commerce worker.')
        self.stopping = False
        self.wakeup = Event()
        if not options['once']:
            signal.signal(signal.SIGTERM, self.stop)
            signal.signal(signal.SIGINT, self.stop)
        failures = 0
        retry_delay = 1
        while not self.stopping:
            try:
                close_old_connections()
                worked = process_next_job()
            except (OperationalError, InterfaceError):
                # Drop broken connections, but never clear a job's durable claim/checkpoint.
                # The next iteration polls the queue; interrupted mutations are reconciled
                # by the existing stale-job path, not blindly replayed.
                connections.close_all()
                if options['once']:
                    raise
                failures += 1
                # Avoid credentials/provider payloads in logs and one Sentry event per poll.
                if failures == 1:
                    logger.warning('Commerce database unavailable; reconnecting with backoff.')
                elif failures == 5 or failures % 10 == 0:
                    logger.error('Commerce database remains unavailable after %s attempts; retrying.', failures)
                self.wakeup.wait(retry_delay)
                retry_delay = min(retry_delay * 2, 30)
                continue
            if failures:
                logger.info('Commerce database connection recovered after %s failed attempts.', failures)
                failures = 0
                retry_delay = 1
            if options['once']:
                break
            if not worked:
                self.wakeup.wait(0.25)

    def stop(self, *args):
        self.stopping = True
        self.wakeup.set()
