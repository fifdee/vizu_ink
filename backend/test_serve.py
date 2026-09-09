import unittest
from unittest.mock import Mock, patch

import serve


class ServiceProcessTests(unittest.TestCase):
    def test_shared_generator_image_starts_only_http_without_etsy_configuration(self):
        process = Mock()
        process.poll.return_value = 0
        with patch.dict('os.environ', {}, clear=True), patch('serve.signal.signal'), patch('serve.subprocess.Popen', return_value=process) as start:
            self.assertEqual(serve.main(), 1)
        self.assertEqual(start.call_count, 1)
        self.assertIn('gunicorn', start.call_args.args[0])

    def test_configured_backend_starts_commerce_worker_and_http(self):
        config = {name: 'configured' for name in ('ETSY_API_KEY', 'ETSY_SHARED_SECRET', 'ETSY_TOKEN_ENCRYPTION_KEY', 'ETSY_PRIVATE_BUCKET_NAME')}
        process = Mock()
        process.poll.return_value = 0
        with patch.dict('os.environ', config, clear=True), patch('serve.signal.signal'), patch('serve.subprocess.Popen', return_value=process) as start:
            serve.main()
        self.assertEqual(start.call_count, 2)
        self.assertEqual(start.call_args_list[0].args[0][1:], ['manage.py', 'commerce_worker'])
        self.assertIn('gunicorn', start.call_args_list[1].args[0])

    def test_missing_private_bucket_disables_worker_even_with_etsy_credentials(self):
        config = {name: 'configured' for name in ('ETSY_API_KEY', 'ETSY_SHARED_SECRET', 'ETSY_TOKEN_ENCRYPTION_KEY')}
        self.assertFalse(serve.commerce_worker_enabled(config))
