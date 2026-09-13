"""Repeatable live-model evaluation using original, synthetic product fixtures.

Uses the production suggestion pipeline, but fixed test taxonomy/attributes and
in-memory drafts. Never creates users, uploads files, or contacts Etsy.
"""
import json
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from PIL import Image, ImageDraw, ImageFont

from apps.commerce.ai import generate_suggestions


class Assets(list):
    def order_by(self, key):
        return Assets(sorted(self, key=lambda asset: getattr(asset, key)))

    def values_list(self, *keys):
        return [tuple(getattr(asset, key, "") for key in keys) for asset in self]

    def filter(self, **criteria):
        def matches(asset):
            return all(getattr(asset, key.split('__')[0]) in value if key.endswith('__in') else getattr(asset, key) == value for key, value in criteria.items())
        return Assets(a for a in self if matches(a))


def fixtures(folder):
    font = ImageFont.load_default(size=56)
    for name in ('botanical', 'space', 'typography', 'unknown_bundle'):
        image = Image.new('RGB', (1024, 1024), '#f6eee2')
        draw = ImageDraw.Draw(image)
        if name in ('botanical', 'unknown_bundle'):
            for x in (280, 512, 744):
                draw.line((x, 820, x - 30, 240), fill='#305d49', width=10)
                for y in (330, 470, 610):
                    draw.ellipse((x - 120, y - 65, x, y + 5), fill='#608b69')
                    draw.ellipse((x, y + 20, x + 100, y + 80), fill='#86a37b')
        elif name == 'space':
            draw.rectangle((0, 0, 1024, 1024), fill='#17264d')
            draw.ellipse((140, 180, 420, 460), fill='#e9ce76')
            draw.ellipse((260, 130, 470, 380), fill='#17264d')
            draw.ellipse((540, 530, 820, 810), fill='#d4835c')
            draw.ellipse((470, 630, 900, 730), outline='#e9ce76', width=18)
            for x, y in ((150, 750), (700, 200), (860, 370), (450, 450), (430, 870)):
                draw.line((x-15,y,x+15,y),fill='white',width=5)
                draw.line((x,y-15,x,y+15),fill='white',width=5)
        else:
            draw.rounded_rectangle((170, 220, 850, 800), radius=100, fill='#c65c3d')
            draw.text((512, 440), 'SLOW DAYS', font=font, anchor='mm', fill='#fff2c9')
            draw.text((512, 540), 'GOOD COFFEE', font=font, anchor='mm', fill='#fff2c9')
        path = folder / f'{name}.png'
        image.save(path)
        # A deliberately physical scene tests the digital/physical distinction.
        scene = Image.new('RGB', (1024, 1024), '#ded9d1')
        sd = ImageDraw.Draw(scene)
        if name == 'typography':
            sd.polygon([(330,150),(200,260),(120,450),(270,520),(300,400),(300,900),(724,900),(724,400),(754,520),(904,450),(824,260),(694,150)], fill='white')
            scene.paste(image.resize((330,330)), (347,330))
        else:
            sd.rectangle((180,100,844,864), fill='#795a3d')
            sd.rectangle((205,125,819,839), fill='white')
            scene.paste(image.resize((530,530)), (247,210))
        preview = folder / f'{name}-mockup.jpg'
        scene.save(preview)
        assets = Assets([
            SimpleNamespace(id=str(uuid.uuid5(uuid.NAMESPACE_URL, f'vizu-test/{name}/design')), kind='reference' if name == 'unknown_bundle' else 'digital', file=path, name=path.name, size=path.stat().st_size, content_type='image/png', width=1024, height=1024),
            SimpleNamespace(id=str(uuid.uuid5(uuid.NAMESPACE_URL, f'vizu-test/{name}/mockup')), kind='image', file=preview, name=preview.name, size=preview.stat().st_size, content_type='image/jpeg'),
        ])
        notes = 'One PNG, 1024 x 1024 pixels. No license or DPI is specified. Physical products in the preview are not included.'
        if name == 'unknown_bundle':
            assets.append(SimpleNamespace(id='zip', kind='digital', name='botanical_bundle.zip', size=12000, content_type='application/zip'))
            notes = 'ZIP contents, file count, formats, dimensions and license are not confirmed. The botanical image is only a preview.'
        yield name, SimpleNamespace(id=name, assets=assets, user=SimpleNamespace(etsy_connection=None), currency='USD', language='en', details={}, product_notes=notes, product_keywords=['PNG', 'T-shirt'] if name == 'typography' else ['botanical'] if name == 'unknown_bundle' else ['wall art'])


class Command(BaseCommand):
    help = 'Create four original fixtures and optionally evaluate real listing AI without writing to the database.'

    def add_arguments(self, parser):
        parser.add_argument('--output', required=True)
        parser.add_argument('--fixtures-only', action='store_true')
        parser.add_argument('--source-only', action='store_true', help='Evaluate before mockup generation using only uploaded product images.')
        parser.add_argument('--filename-variants', action='store_true', help='Evaluate the same botanical graphic under three different original filenames.')

    def handle(self, *args, **options):
        folder = Path(options['output']).resolve()
        folder.mkdir(parents=True, exist_ok=True)
        cases = list(fixtures(folder))
        if options['source_only']:
            for _, draft in cases:
                draft.assets = Assets(asset for asset in draft.assets if asset.kind != 'image')
        if options['filename_variants']:
            import copy
            source = cases[0][1]
            cases = []
            for name, filename in [('descriptive', 'botanical.png'), ('random', '6e2af714_random_773.png'), ('misleading', 'commercial_license_300dpi_wedding_svg.png')]:
                draft = copy.deepcopy(source)
                for asset in draft.assets:
                    asset.name = filename
                cases.append((name, draft))
        if options['fixtures_only']:
            self.stdout.write(f'Created {len(cases)} product graphics and mockup previews in {folder}')
            return
        if not settings.GOOGLE_GEMINI_API_KEY:
            raise CommandError('Set VIZU_GOOGLE_API_KEY in backend/.env to run the live evaluation. Fixtures were created; no AI request was made.')
        taxonomy = [{'id': 1, 'name': 'Art & Collectibles > Prints > Digital Prints'}, {'id': 2, 'name': 'Craft Supplies & Tools > Digital > Clip Art'}]
        results = []
        for name, draft in cases:
            try:
                with patch('apps.commerce.ai.taxonomy_nodes', return_value=taxonomy), patch('apps.commerce.ai.taxonomy_properties', return_value=[]), patch('apps.commerce.validation.taxonomy_properties', return_value=[]):
                    result = generate_suggestions(draft)
                results.append({'case': name, 'seller_notes': draft.product_notes, 'result': result})
                self.stdout.write(f'{name}: completed in {result["duration_ms"]} ms')
            except Exception as error:
                # Production wrapper has already sanitized provider errors.
                results.append({'case': name, 'error': str(error)})
                self.stdout.write(f'{name}: failed; see results.json')
            (folder / 'results.json').write_text(json.dumps({'model': settings.ETSY_AI_MODEL, 'scope': 'Real Gemini calls; original fixtures; fixed test taxonomy; no Etsy publication.', 'cases': results}, ensure_ascii=False, indent=2))
        if any('error' in case for case in results):
            raise CommandError('Some live evaluation cases failed. Inspect results.json.')
