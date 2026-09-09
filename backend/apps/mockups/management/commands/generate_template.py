"""
Django management command to automatically generate mockup templates.

Mimics the UI flow: prompt enhancement → image generation → auto-masking →
tag/SEO generation → upscaling.

Usage:
    python manage.py generate_template              # Generate 1 template
    python manage.py generate_template --count 5    # Generate 5 templates
    python manage.py generate_template --dry-run    # Prompt + paid enhancement only (no image generation)
"""
import io
import uuid
import random
import time
import requests

from django.core.management.base import BaseCommand, CommandError
from django.conf import settings
from django.contrib.auth import get_user_model
from PIL import Image

from apps.mockups.models import Mockup
from apps.mockups.views import (
    enhance_and_validate_prompt_with_gemini,
    generate_tags_with_gemini,
)
from apps.mockups.upscale import process_upscale_task
from apps.mockups.views import process_auto_mask_task
from apps.common.utils.r2 import upload_file_content

User = get_user_model()

# Same categories used in the MockupEditor UI
MOCKUP_CATEGORIES = [
    {
        'name': 'Apparel',
        'items': [
            'T-shirt Mockup', 'Hoodie Mockup', 'Sweatshirt Mockup',
            'Tote Bag Mockup', 'Cap Mockup', 'Socks Mockup', 'Leggings Mockup',
        ],
    },
    {
        'name': 'Devices',
        'items': [
            'iPhone Mockup', 'MacBook Mockup', 'iPad Mockup',
            'Smartwatch Mockup', 'Multi-Device Scene',
        ],
    },
    {
        'name': 'Print',
        'items': [
            'Business Card Mockup', 'Flyer Mockup', 'Book Cover Mockup',
            'Magazine Mockup', 'Sticker Mockup', 'Notebook Mockup',
        ],
    },
    {
        'name': 'Home',
        'items': [
            'Wall Art Mockup', 'Mug Mockup', 'Pillow Mockup',
            'Bedding Mockup', 'Candle Mockup',
        ],
    },
    {
        'name': 'Packaging',
        'items': [
            'Box Mockup', 'Bottle Mockup', 'Cosmetic Jar Mockup',
            'Pouch Mockup', 'Can Mockup',
        ],
    },
    {
        'name': 'Outdoor',
        'items': [
            'Billboard Mockup', 'Bus Stop Mockup',
            'Signage Mockup', 'Vehicle Wrap Mockup',
        ],
    },
]

# Flatten all items for random selection
ALL_PROMPTS = []
for cat in MOCKUP_CATEGORIES:
    for item in cat['items']:
        ALL_PROMPTS.append({'category': cat['name'], 'prompt': item})


def _get_admin_user():
    """Authenticate and return the admin user configured in settings."""
    email = settings.GENERATOR_ADMIN_EMAIL
    password = settings.GENERATOR_ADMIN_PASSWORD

    if not email or not password:
        raise Exception(
            'GENERATOR_ADMIN_EMAIL and GENERATOR_ADMIN_PASSWORD must be set '
            'in environment variables.'
        )

    try:
        user = User.objects.get(email=email)
    except User.DoesNotExist:
        raise Exception(f'Admin user with email "{email}" does not exist.')

    if not user.check_password(password):
        raise Exception('Invalid GENERATOR_ADMIN_PASSWORD.')

    if not user.is_superuser and not user.is_staff:
        raise Exception(f'User "{email}" is not an admin/staff user.')

    return user


def _pick_random_prompt():
    """Pick a random prompt from the category list."""
    choice = random.choice(ALL_PROMPTS)
    return choice['category'], choice['prompt']


def _enhance_prompt(prompt, max_retries=3):
    """
    Call Gemini to enhance the prompt and get masking products.
    Retries with a different prompt on REJECT.
    """
    for attempt in range(max_retries):
        result = enhance_and_validate_prompt_with_gemini(prompt)
        enhanced = result.get('enhanced_prompt', prompt)

        if enhanced.startswith('REJECT:'):
            print(f'  [REJECTED] {enhanced}')
            if attempt < max_retries - 1:
                _, prompt = _pick_random_prompt()
                print(f'  Retrying with: {prompt}')
                continue
            raise Exception(f'All prompt attempts rejected. Last: {enhanced}')

        return enhanced, result.get('masking_products'), prompt

    raise Exception('Failed to enhance prompt after retries.')


def _generate_image(enhanced_prompt):
    """
    Call Runware API to generate an image from the enhanced prompt.
    Returns the image URL.
    """
    runware_url = 'https://api.runware.ai/v1'
    headers = {
        'Content-Type': 'application/json',
        'Authorization': f'Bearer {settings.RUNWARE_API_KEY}',
    }

    rw_body = [
        {
            'taskType': 'imageInference',
            'numberResults': 1,
            'outputFormat': 'JPEG',
            'width': 1024,
            'height': 1024,
            'includeCost': True,
            'outputType': ['URL'],
            'model': 'openai:4@1',
            'positivePrompt': enhanced_prompt,
            'taskUUID': str(uuid.uuid4()),
        }
    ]

    rw_res = requests.post(runware_url, json=rw_body, headers=headers).json()

    if 'data' in rw_res and len(rw_res['data']) > 0:
        image_url = rw_res['data'][0].get('imageURL')
        cost = rw_res['data'][0].get('cost', 'N/A')
        print(f'  [Runware] Image generated. Cost: {cost}')
        return image_url
    elif 'errors' in rw_res:
        raise Exception(f"Runware Error: {rw_res['errors'][0]['message']}")
    else:
        raise Exception('Runware returned no data.')


def _download_and_process_image(image_url):
    """
    Download the image, resize to 1024×1024 max as WebP,
    and create a 512×512 thumbnail.
    Returns (base_webp_bytes, thumb_webp_bytes).
    """
    resp = requests.get(image_url)
    resp.raise_for_status()

    img = Image.open(io.BytesIO(resp.content))
    if img.mode in ('RGBA', 'P'):
        img = img.convert('RGB')

    # Base image: max 1024×1024
    max_dim = 1024
    if max(img.width, img.height) > max_dim:
        ratio = max_dim / max(img.width, img.height)
        img = img.resize(
            (int(img.width * ratio), int(img.height * ratio)),
            Image.LANCZOS,
        )

    base_buf = io.BytesIO()
    img.save(base_buf, format='WEBP', quality=85)
    base_bytes = base_buf.getvalue()

    # Thumbnail: max 512×512
    thumb_img = img.copy()
    thumb_max = 512
    if max(thumb_img.width, thumb_img.height) > thumb_max:
        ratio = thumb_max / max(thumb_img.width, thumb_img.height)
        thumb_img = thumb_img.resize(
            (int(thumb_img.width * ratio), int(thumb_img.height * ratio)),
            Image.LANCZOS,
        )

    thumb_buf = io.BytesIO()
    thumb_img.save(thumb_buf, format='WEBP', quality=75)
    thumb_bytes = thumb_buf.getvalue()

    return base_bytes, thumb_bytes


def _upload_images_to_r2(base_bytes, thumb_bytes, mockup_id):
    """
    Upload base image and thumbnail to R2.
    Returns (base_image_path, thumbnail_path).
    """
    uid = str(uuid.uuid4())[:8]
    base_path = f'mockups/{mockup_id}/base_{uid}.webp'
    thumb_path = f'mockups/{mockup_id}/thumb_{uid}.webp'

    if not upload_file_content(base_path, base_bytes, 'image/webp'):
        raise Exception('Failed to upload base image to R2.')

    if not upload_file_content(thumb_path, thumb_bytes, 'image/webp'):
        raise Exception('Failed to upload thumbnail to R2.')

    return base_path, thumb_path


def generate_single_template(admin_user, dry_run=False):
    """
    Generate a single mockup template end-to-end.
    Returns the Mockup object, or None on failure.
    """
    mockup = None

    try:
        # 1. Pick random prompt
        category, prompt = _pick_random_prompt()
        print(f'\n{"="*60}')
        print(f'[Generator] Category: {category} | Prompt: "{prompt}"')

        # 2. Enhance prompt with Gemini
        print('[Generator] Step 1/5: Enhancing prompt with Gemini...')
        enhanced_prompt, masking_products, final_prompt = _enhance_prompt(prompt)
        print(f'  Enhanced: {enhanced_prompt[:120]}...')
        print(f'  Masking products: {masking_products}')

        if dry_run:
            print('[Generator] DRY RUN — skipping image generation and beyond.')
            return None

        # 3. Generate image with Runware
        print('[Generator] Step 2/5: Generating image with Runware...')
        image_url = _generate_image(enhanced_prompt)
        print(f'  Image URL: {image_url[:80]}...')

        # 4. Download, resize, and upload
        print('[Generator] Step 3/5: Processing and uploading image...')
        base_bytes, thumb_bytes = _download_and_process_image(image_url)
        print(f'  Base: {len(base_bytes):,} bytes | Thumb: {len(thumb_bytes):,} bytes')

        # Create Mockup record first (need ID for R2 path)
        mockup = Mockup.objects.create(
            creator=admin_user,
            is_public=True,
            status='pending',
        )

        base_path, thumb_path = _upload_images_to_r2(
            base_bytes, thumb_bytes, mockup.id
        )
        mockup.base_image_path = base_path
        mockup.thumbnail_path = thumb_path
        mockup.save(update_fields=['base_image_path', 'thumbnail_path'])
        print(f'  Mockup #{mockup.id} created. R2 paths set.')

        # 5. Auto-mask (synchronous)
        if masking_products:
            print('[Generator] Step 4/5: Auto-masking...')
            process_auto_mask_task(mockup.id, masking_products)
            mockup.refresh_from_db()
            print(f'  Auto-mask status: {mockup.auto_mask_status}')
        else:
            print('[Generator] Step 4/5: No masking products — skipping auto-mask.')

        # 6. Generate tags/SEO with Gemini
        print('[Generator] Step 5/5: Generating tags and SEO metadata...')
        tag_result = generate_tags_with_gemini(mockup.id)
        print(f'  Title: {tag_result["seo_title"]}')
        print(f'  Tags: {tag_result["tags"][:5]}...')

        # 7. Upscale (synchronous)
        print('[Generator] Bonus: Upscaling with Fal.ai...')
        process_upscale_task(mockup.id)
        mockup.refresh_from_db()
        print(f'  Upscale status: {mockup.upscale_status}')

        print(f'[Generator] ✅ Template #{mockup.id} created successfully!')
        print(f'  Title: {mockup.seo_title}')
        print(f'  Slug: {mockup.slug}')
        print(f'  Status: {mockup.status} (pending admin approval)')
        return mockup

    except Exception as e:
        print(f'[Generator] ❌ Error: {e}')
        # Clean up partially-created mockup
        if mockup and mockup.id:
            try:
                print(f'  Cleaning up mockup #{mockup.id}...')
                mockup.delete()
            except Exception as cleanup_err:
                print(f'  Cleanup error: {cleanup_err}')
        return None


class Command(BaseCommand):
    help = 'Automatically generate mockup templates using AI.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--count',
            type=int,
            default=1,
            help='Number of templates to generate (default: 1)',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Only pick prompts and enhance them (no image gen / uploads)',
        )

    def handle(self, *args, **options):
        count = options['count']
        dry_run = options['dry_run']
        if count < 1:
            raise CommandError('--count must be at least 1.')

        self.stdout.write(self.style.NOTICE(
            f'\n[Generator] Starting automated template generation. '
            f'Count: {count} | Dry run: {dry_run}'
        ))

        # Authenticate admin
        try:
            admin_user = _get_admin_user()
            self.stdout.write(self.style.SUCCESS(
                f'[Generator] Authenticated as: {admin_user.email}'
            ))
        except Exception as e:
            raise CommandError(f'[Generator] Auth failed: {e}') from e

        success_count = 0
        fail_count = 0

        for i in range(count):
            self.stdout.write(f'\n--- Template {i+1}/{count} ---')
            result = generate_single_template(admin_user, dry_run=dry_run)
            if result or dry_run:
                success_count += 1
            else:
                fail_count += 1

            # Small delay between templates to avoid rate limits
            if i < count - 1 and not dry_run:
                delay = random.uniform(3, 8)
                print(f'[Generator] Waiting {delay:.1f}s before next template...')
                time.sleep(delay)

        self.stdout.write(self.style.SUCCESS(
            f'\n[Generator] Done! '
            f'Success: {success_count} | Failed: {fail_count}'
        ))

        if fail_count:
            raise CommandError(f'[Generator] {fail_count} template(s) failed.')
