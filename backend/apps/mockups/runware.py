"""Runware requests shared by interactive and scheduled template generation."""
import logging
import time
import uuid

import requests


logger = logging.getLogger(__name__)
API_URL = 'https://api.runware.ai/v1'
# GPT Image 1.5 (openai:4@1) was retired on 2026-12-01.
# https://runware.ai/docs/models/openai-gpt-image-2-6-sunburst
TEMPLATE_MODEL = 'openai:gpt-image@2.6-sunburst'
MASK_MODEL = 'prunaai:2@1'
GENERATION_TIMEOUT = 300


class RunwareError(RuntimeError):
    pass


def _image_task(model, prompt, output_format):
    return {
        'taskType': 'imageInference',
        'taskUUID': str(uuid.uuid4()),
        'model': model,
        'positivePrompt': prompt,
        'numberResults': 1,
        'width': 1024,
        'height': 1024,
        'outputType': 'URL',
        'outputFormat': output_format,
        'includeCost': True,
    }


def generate_template_image(prompt, *, api_key):
    return _run_image(_image_task(TEMPLATE_MODEL, prompt, 'JPG'), api_key, 'base image')


def generate_mask_image(reference_url, product, *, api_key):
    task = _image_task(
        MASK_MODEL,
        f'Change color of white areas of {product} to flat 2D, pure #00FF00 green, on pure #000000 black background.',
        'WEBP',
    )
    task.update({
        'inputs': {'referenceImages': [reference_url]},
        'safety': {'checkContent': False},
        'providerSettings': {'prunaai': {'turbo': True}},
    })
    return _run_image(task, api_key, 'mask preparation')


def _run_image(task, api_key, stage):
    """Submit once; poll the same task if Runware exceeds its sync time limit."""
    model, task_id = task['model'], task['taskUUID']
    context = f'stage={stage}; model={model}; task={task_id}'

    def fail(message, http_status=None, error=None):
        details = context
        if http_status is not None:
            details += f'; HTTP {http_status}'
        if isinstance(error, dict):
            for field in ('code', 'parameter'):
                if error.get(field):
                    details += f'; {field}={error[field]}'
        # Do not log request bodies, credentials, prompts, or signed image URLs.
        logger.warning('Runware request failed [%s]', details)
        raise RunwareError(f'Runware Error: {message} [{details}]')

    if not api_key:
        fail('Runware API key is not configured.')
    headers = {'Content-Type': 'application/json', 'Authorization': f'Bearer {api_key}'}
    logger.info('Runware request started [%s]', context)
    deadline = time.monotonic() + GENERATION_TIMEOUT
    body = [task]
    poll_delay = 2
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            fail('Timed out waiting for the generated image.')
        try:
            response = requests.post(
                API_URL, json=body, headers=headers,
                timeout=(10, min(130, remaining)),
            )
        except requests.RequestException as exc:
            # A failed connection may still have submitted a paid task. Never
            # retry imageInference or silently switch to a different model.
            fail(f'Network request failed ({type(exc).__name__}).')
        try:
            payload = response.json()
        except ValueError:
            fail('Runware returned a non-JSON response.', response.status_code)
        if not isinstance(payload, dict):
            fail('Runware returned an unexpected response.', response.status_code)
        errors = payload.get('errors')
        if isinstance(errors, list) and errors:
            error = errors[0]
            message = error.get('message') if isinstance(error, dict) else None
            fail(message or 'Runware rejected the request.', response.status_code, error)
        if not 200 <= response.status_code < 300:
            fail('Runware returned an unsuccessful response.', response.status_code)
        data = payload.get('data')
        result = data[0] if isinstance(data, list) and data else None
        if not isinstance(result, dict):
            fail('Runware returned no image data.', response.status_code)
        if result.get('status') == 'error':
            fail(result.get('message') or 'Image generation failed.', response.status_code, result)
        if result.get('imageURL'):
            logger.info('Runware request completed [%s]', context)
            return result
        if result.get('status') != 'processing':
            fail('Runware returned no image URL.', response.status_code)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            fail('Timed out waiting for the generated image.')
        time.sleep(min(poll_delay, remaining))
        poll_delay = min(poll_delay * 2, 10)
        body = [{'taskType': 'getResponse', 'taskUUID': task_id}]
