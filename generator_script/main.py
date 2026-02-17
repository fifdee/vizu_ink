"""
Standalone entry point for the Mockup Template Generator.

Bootstraps Django from the backend/ directory, then runs the generation
pipeline. Designed to be deployed as a separate Railway Cron service
pointing to the generator_script/ root directory.

Usage:
    python main.py                  # Generate 5 templates (default)
    python main.py --count 3        # Generate 3 templates
    python main.py --dry-run        # Prompt + enhancement only
"""
import sys
import os
import argparse
import time
import random


def setup_django():
    """Bootstrap Django by adding the backend dir to sys.path."""
    script_dir = os.path.dirname(os.path.abspath(__file__))

    # Check multiple possible locations:
    # 1. Docker/Railway: /app/backend (sibling in container)
    # 2. Local dev: ../backend (sibling in repo)
    candidates = [
        os.path.join(script_dir, '..', 'backend'),   # local dev
        os.path.join('/app', 'backend'),               # Docker container
    ]

    backend_dir = None
    for candidate in candidates:
        candidate = os.path.abspath(candidate)
        if os.path.exists(os.path.join(candidate, 'manage.py')):
            backend_dir = candidate
            break

    if not backend_dir:
        print(f'ERROR: Backend directory not found. Searched: {candidates}')
        sys.exit(1)

    # Add backend to path so Django can find its apps and settings
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)

    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'mockup_generator.settings')

    import django
    django.setup()
    print(f'[Generator] Django initialized from {backend_dir}')


def main():
    parser = argparse.ArgumentParser(description='Automated Mockup Template Generator')
    parser.add_argument(
        '--count', type=int, default=5,
        help='Number of templates to generate (default: 5)',
    )
    parser.add_argument(
        '--dry-run', action='store_true',
        help='Only pick prompts and enhance them (no image gen / uploads)',
    )
    args = parser.parse_args()

    # Bootstrap Django BEFORE importing any Django modules
    setup_django()

    # Now safe to import Django-dependent code
    from apps.mockups.management.commands.generate_template import (
        generate_single_template,
        _get_admin_user,
    )

    print(f'\n[Generator] Starting automated template generation.')
    print(f'[Generator] Count: {args.count} | Dry run: {args.dry_run}')

    # Authenticate admin
    try:
        admin_user = _get_admin_user()
        print(f'[Generator] Authenticated as: {admin_user.email}')
    except Exception as e:
        print(f'[Generator] Auth failed: {e}')
        sys.exit(1)

    success_count = 0
    fail_count = 0

    for i in range(args.count):
        print(f'\n--- Template {i+1}/{args.count} ---')
        result = generate_single_template(admin_user, dry_run=args.dry_run)
        if result or args.dry_run:
            success_count += 1
        else:
            fail_count += 1

        # Small delay between templates to avoid rate limits
        if i < args.count - 1 and not args.dry_run:
            delay = random.uniform(3, 8)
            print(f'[Generator] Waiting {delay:.1f}s before next template...')
            time.sleep(delay)

    print(f'\n[Generator] Done! Success: {success_count} | Failed: {fail_count}')

    if fail_count > 0:
        sys.exit(1)


if __name__ == '__main__':
    main()
