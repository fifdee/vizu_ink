"""Runware contract and failure handling; no paid API requests."""
import unittest
from unittest.mock import Mock, patch
from uuid import UUID

import requests

from . import runware


def response(payload, status=200):
    return Mock(status_code=status, json=Mock(return_value=payload))


@patch('apps.mockups.runware.requests.post')
class RunwareTests(unittest.TestCase):
    def test_base_image_uses_selected_successor_and_current_request_contract(self, post):
        post.return_value = response({'data': [{'imageURL': 'https://images.test/base.jpg', 'cost': 0.1}]})
        result = runware.generate_template_image('white shirt on table', api_key='test-key')
        self.assertEqual(result['imageURL'], 'https://images.test/base.jpg')
        task = post.call_args.kwargs['json'][0]
        self.assertEqual(task['model'], 'openai:gpt-image@2.6-sunburst')
        self.assertEqual(task['outputType'], 'URL')
        self.assertEqual(task['outputFormat'], 'JPG')
        self.assertEqual((task['width'], task['height']), (1024, 1024))
        self.assertEqual(task['positivePrompt'], 'white shirt on table')
        self.assertEqual(UUID(task['taskUUID']).version, 4)
        self.assertEqual(result['cost'], 0.1)

    def test_mask_preserves_model_reference_and_turbo_settings(self, post):
        post.return_value = response({'data': [{'imageURL': 'https://images.test/mask.webp'}]})
        runware.generate_mask_image('https://private.test/base?signature=secret', 'shirt', api_key='test-key')
        task = post.call_args.kwargs['json'][0]
        self.assertEqual(task['model'], 'prunaai:2@1')
        self.assertEqual(task['inputs']['referenceImages'], ['https://private.test/base?signature=secret'])
        self.assertEqual(task['providerSettings'], {'prunaai': {'turbo': True}})
        self.assertEqual(task['safety'], {'checkContent': False})
        self.assertEqual(task['outputFormat'], 'WEBP')
        self.assertEqual(task['outputType'], 'URL')
        self.assertEqual(task['positivePrompt'],
                         'Change color of white areas of shirt to flat 2D, pure #00FF00 green, on pure #000000 black background.')

    def test_model_rejection_has_actionable_context_without_fallback(self, post):
        post.return_value = response({'errors': [{
            'code': 'invalidModel', 'parameter': 'model',
            'message': "Invalid value for 'model' parameter.",
        }]}, 400)
        with self.assertLogs(runware.logger, level='WARNING') as logs:
            with self.assertRaises(runware.RunwareError) as caught:
                runware.generate_template_image('private prompt', api_key='secret-key')
        message = str(caught.exception)
        for expected in ('base image', 'openai:gpt-image@2.6-sunburst', 'HTTP 400', 'invalidModel', 'parameter=model'):
            self.assertIn(expected, message)
        self.assertIn(post.call_args.kwargs['json'][0]['taskUUID'], message)
        self.assertNotIn('secret-key', str(logs.output))
        self.assertNotIn('private prompt', str(logs.output))
        post.assert_called_once()

    def test_delayed_generation_polls_same_task_without_submitting_again(self, post):
        post.side_effect = [
            response({'data': [{'status': 'processing'}]}),
            response({'data': [{'status': 'processing'}]}),
            response({'data': [{'status': 'success', 'imageURL': 'https://images.test/base.jpg'}]}),
        ]
        with patch.object(runware.time, 'sleep') as sleep:
            result = runware.generate_template_image('white shirt', api_key='test-key')
        self.assertEqual(result['imageURL'], 'https://images.test/base.jpg')
        task_id = post.call_args_list[0].kwargs['json'][0]['taskUUID']
        for call in post.call_args_list[1:]:
            self.assertEqual(call.kwargs['json'], [{'taskType': 'getResponse', 'taskUUID': task_id}])
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [2, 4])

    def test_polling_is_bounded(self, post):
        post.return_value = response({'data': [{'status': 'processing'}]})
        with patch.object(runware.time, 'monotonic', side_effect=[0, 0, 301]):
            with self.assertRaisesRegex(runware.RunwareError, 'Timed out'):
                runware.generate_template_image('white shirt', api_key='test-key')
        post.assert_called_once()

    def test_no_image_url_is_never_success(self, post):
        for payload in ({'data': []}, {'data': [{}]}, {'data': [{'status': 'success'}]}, []):
            with self.subTest(payload=payload):
                post.return_value = response(payload)
                with self.assertRaises(runware.RunwareError):
                    runware.generate_template_image('white shirt', api_key='test-key')

    def test_non_json_http_failure_has_status_and_stage(self, post):
        post.return_value = Mock(status_code=502, json=Mock(side_effect=ValueError('not JSON')))
        with self.assertRaisesRegex(runware.RunwareError, 'mask preparation.*HTTP 502'):
            runware.generate_mask_image('https://private.test/base', 'shirt', api_key='test-key')

    def test_network_failure_does_not_repeat_paid_generation(self, post):
        post.side_effect = requests.Timeout('sensitive transport details')
        with self.assertRaises(runware.RunwareError) as caught:
            runware.generate_template_image('white shirt', api_key='test-key')
        self.assertIn('Timeout', str(caught.exception))
        self.assertNotIn('sensitive transport details', str(caught.exception))
        post.assert_called_once()

    def test_missing_api_key_fails_before_network_call(self, post):
        with self.assertRaisesRegex(runware.RunwareError, 'API key is not configured'):
            runware.generate_template_image('white shirt', api_key='')
        post.assert_not_called()
