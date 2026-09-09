from io import StringIO
from types import SimpleNamespace
from unittest.mock import patch

from django.core.management import call_command, CommandError
from django.test import SimpleTestCase


COMMAND = 'apps.mockups.management.commands.generate_template'


class GenerationCommandTests(SimpleTestCase):
    def test_invalid_batch_size_fails_before_authentication(self):
        with patch(f'{COMMAND}._get_admin_user') as authenticate:
            with self.assertRaisesMessage(CommandError, '--count must be at least 1'):
                call_command('generate_template', count=0, stdout=StringIO())
        authenticate.assert_not_called()

    def test_authentication_failure_is_reported_to_cron(self):
        with patch(f'{COMMAND}._get_admin_user', side_effect=ValueError('Invalid credentials')):
            with self.assertRaisesMessage(CommandError, 'Auth failed'):
                call_command('generate_template', stdout=StringIO())

    def test_partial_failure_finishes_batch_but_reports_unsuccessful_run(self):
        admin = SimpleNamespace(email='admin@example.test')
        with (
            patch(f'{COMMAND}._get_admin_user', return_value=admin),
            patch(f'{COMMAND}.generate_single_template', side_effect=[None, object()]) as generate,
            patch(f'{COMMAND}.time.sleep'),
        ):
            with self.assertRaisesMessage(CommandError, '1 template(s) failed'):
                call_command('generate_template', count=2, stdout=StringIO())
        self.assertEqual(generate.call_count, 2)
