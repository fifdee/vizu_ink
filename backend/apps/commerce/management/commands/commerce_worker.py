import signal
import time

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections

from apps.commerce.etsy import configured
from apps.commerce.jobs import process_next_job
from apps.commerce.storage import storage_ready


class Command(BaseCommand):
    help = 'Process durable Etsy upload and AI suggestion jobs.'

    def add_arguments(self, parser):
        parser.add_argument('--once', action='store_true', help='Process one queued job and exit.')

    def handle(self, *args, **options):
        if not configured() or not storage_ready():
            raise CommandError('Configure Etsy credentials and private product storage before starting the commerce worker.')
        self.stopping = False
        if not options['once']:
            signal.signal(signal.SIGTERM, self.stop)
            signal.signal(signal.SIGINT, self.stop)
        while not self.stopping:
            close_old_connections()
            worked = process_next_job()
            if options['once']:
                break
            if not worked:
                time.sleep(0.25)

    def stop(self, *args):
        self.stopping = True
