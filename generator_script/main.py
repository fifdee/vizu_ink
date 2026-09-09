"""Railway cron entry point; generation lives in the Django command."""

import os
from pathlib import Path
import sys


def setup_django():
    candidates = [Path(__file__).resolve().parents[1] / 'backend', Path('/app/backend')]
    backend_dir = next((path for path in candidates if (path / 'manage.py').is_file()), None)
    if backend_dir is None:
        raise SystemExit('Backend directory not found; deploy with the sibling backend directory.')
    sys.path.insert(0, str(backend_dir))
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'mockup_generator.settings')


def main(argv=None):
    setup_django()
    from django.core.management import execute_from_command_line

    # Keep the cron service's default of five; an explicit --count overrides it.
    execute_from_command_line([
        __file__, 'generate_template', '--count', '5',
        *(sys.argv[1:] if argv is None else argv),
    ])


if __name__ == '__main__':
    main()
