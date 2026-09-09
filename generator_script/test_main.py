import unittest
from unittest.mock import patch

from generator_script.main import main


class CronEntryPointTests(unittest.TestCase):
    @patch('generator_script.main.setup_django')
    @patch('django.core.management.execute_from_command_line')
    def test_default_batch_and_explicit_options_reach_shared_command(self, execute, setup):
        main([])
        self.assertEqual(execute.call_args.args[0][1:], ['generate_template', '--count', '5'])
        main(['--count', '2', '--dry-run'])
        self.assertEqual(execute.call_args.args[0][1:], [
            'generate_template', '--count', '5', '--count', '2', '--dry-run',
        ])

    @patch('generator_script.main.setup_django')
    @patch('django.core.management.execute_from_command_line', side_effect=SystemExit(1))
    def test_failed_command_keeps_failure_exit_status(self, execute, setup):
        with self.assertRaises(SystemExit) as error:
            main([])
        self.assertEqual(error.exception.code, 1)
