"""Retag the shared library with a resumable audit file; leave SEO unchanged."""
import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections

from apps.mockups.models import Mockup
from apps.mockups.views import generate_tags_with_gemini


class Command(BaseCommand):
    help = 'Retag public approved/pending templates while preserving SEO and private templates.'

    def add_arguments(self, parser):
        parser.add_argument('--apply', action='store_true')
        parser.add_argument('--audit', default='/tmp/vizu-template-retag.jsonl')
        parser.add_argument('--limit', type=int)

    def handle(self, *args, **options):
        audit = Path(options['audit'])
        done = set()
        if audit.exists():
            for line in audit.read_text().splitlines():
                row = json.loads(line)
                if row.get('status') == 'ok':
                    done.add(row['id'])
        ids = list(Mockup.objects.filter(is_public=True, status__in=['approved', 'pending'])
                   .exclude(base_image_path__isnull=True).exclude(base_image_path='')
                   .exclude(pk__in=done).order_by('pk').values_list('pk', flat=True))
        if options['limit'] is not None:
            if options['limit'] < 1:
                raise CommandError('Limit must be positive.')
            ids = ids[:options['limit']]
        self.stdout.write(f'Pending: {len(ids)}; already completed: {len(done)}', ending='\n')
        if not options['apply']:
            return
        errors = 0
        for index, pk in enumerate(ids, 1):
            close_old_connections()
            before = Mockup.objects.get(pk=pk)
            record = {'id': pk, 'old_tags': before.tags, 'seo_title': before.seo_title,
                      'seo_description': before.seo_description, 'slug': before.slug}
            try:
                result = generate_tags_with_gemini(pk, update_seo=False)
                record.update(status='ok', tags=result['tags'])
            except Exception as error:
                errors += 1
                record.update(status='error', error_type=type(error).__name__)
            with audit.open('a') as file:
                file.write(json.dumps(record) + '\n')
            self.stdout.write(f'{index}/{len(ids)} template {pk}: {record["status"]}')
            self.stdout.flush()
        if errors:
            raise CommandError(f'{errors} templates failed. Rerun with the same audit file to retry only failures.')
