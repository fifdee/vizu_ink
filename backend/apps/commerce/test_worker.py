from unittest.mock import Mock, call, patch

from django.db import InterfaceError, OperationalError
from django.test import SimpleTestCase

from .management.commands.commerce_worker import Command

MODULE = 'apps.commerce.management.commands.commerce_worker.'


class CommerceWorkerRecoveryTests(SimpleTestCase):
    def setUp(self):
        for name in ('configured', 'storage_ready'):
            patcher = patch(MODULE + name, return_value=True)
            patcher.start()
            self.addCleanup(patcher.stop)
        for name in ('signal.signal', 'close_old_connections', 'connections.close_all'):
            patcher = patch(MODULE + name)
            mock = patcher.start()
            self.addCleanup(patcher.stop)
            if name == 'connections.close_all':
                self.close = mock
        self.event = Mock()
        patcher = patch(MODULE + 'Event', return_value=self.event)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.command = Command()

    def finish(self):
        self.command.stop()
        return True

    def test_connection_failures_back_off_then_resume_without_exiting(self):
        outcomes = iter([OperationalError('private DSN'), InterfaceError('closed'), None])
        def attempt():
            error = next(outcomes)
            if error:
                raise error
            return self.finish()
        with patch(MODULE + 'process_next_job', side_effect=attempt) as work:
            with self.assertLogs(MODULE.rstrip('.'), level='INFO') as logs:
                self.command.handle(once=False)
        self.assertEqual(self.event.wait.call_args_list, [call(1), call(2)])
        self.assertEqual(self.close.call_count, 2)
        self.assertEqual(work.call_count, 3)
        self.assertNotIn('private DSN', str(logs.output))
        self.assertIn('recovered', str(logs.output))

    def test_backoff_caps_at_thirty_seconds_and_persistent_failure_is_reported(self):
        attempts = 0
        def work():
            nonlocal attempts
            attempts += 1
            if attempts == 9:
                return self.finish()
            raise InterfaceError('closed')
        with patch(MODULE + 'process_next_job', side_effect=work), self.assertLogs(MODULE.rstrip('.'), level='WARNING') as logs:
            self.command.handle(once=False)
        self.assertEqual([c.args[0] for c in self.event.wait.call_args_list], [1, 2, 4, 8, 16, 30, 30, 30])
        self.assertTrue(any('ERROR' in line for line in logs.output))

    def test_recovery_resets_the_retry_delay(self):
        attempts = 0
        def work():
            nonlocal attempts
            attempts += 1
            if attempts in (1, 2, 4):
                raise OperationalError('offline')
            if attempts == 5:
                return self.finish()
            return True
        with patch(MODULE + 'process_next_job', side_effect=work), patch(MODULE + 'logger'):
            self.command.handle(once=False)
        self.assertEqual(self.event.wait.call_args_list, [call(1), call(2), call(1)])

    def test_shutdown_interrupts_reconnection_wait(self):
        self.event.wait.side_effect = lambda delay: self.command.stop()
        with patch(MODULE + 'process_next_job', side_effect=OperationalError('offline')) as work, patch(MODULE + 'logger'):
            self.command.handle(once=False)
        self.assertEqual(work.call_count, 1)
        self.event.set.assert_called_once()

    def test_once_reports_database_failure_instead_of_silently_succeeding(self):
        with patch(MODULE + 'process_next_job', side_effect=OperationalError('offline')):
            with self.assertRaises(OperationalError):
                self.command.handle(once=True)
        self.event.wait.assert_not_called()
        self.close.assert_called_once()

    def test_unexpected_programming_errors_are_not_retried(self):
        with patch(MODULE + 'process_next_job', side_effect=ValueError('bug')):
            with self.assertRaises(ValueError):
                self.command.handle(once=False)
        self.event.wait.assert_not_called()
