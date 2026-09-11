"""Validate browser-rendered MP4s; no server-side video generation."""
import hashlib
import json
import math
import subprocess
import tempfile

from rest_framework.exceptions import ValidationError


def gallery_signature(draft):
    rows = draft.assets.filter(kind='image').order_by('rank', 'created_at').values_list('id', 'checksum')
    return hashlib.sha256('|'.join(f'{pk}:{checksum}' for pk, checksum in rows).encode()).hexdigest()


def inspect_video(raw):
    if len(raw) < 12 or raw[4:8] != b'ftyp':
        raise ValidationError({'file': 'Upload an MP4 video generated from your gallery.'})
    try:
        with tempfile.NamedTemporaryFile(suffix='.mp4') as source:
            source.write(raw)
            source.flush()
            result = subprocess.run(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file',
                '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,duration',
                '-of', 'json', source.name], capture_output=True, timeout=15, check=True)
        info = json.loads(result.stdout)
        streams = info['streams']
        video = [s for s in streams if s.get('codec_type') == 'video']
        duration = float(info['format']['duration'])
        if (len(video) != 1 or len(streams) != 1 or video[0]['codec_name'] != 'h264'
                or not math.isfinite(duration) or not 6 <= duration <= 8
                or min(video[0]['width'], video[0]['height']) < 500
                or max(video[0]['width'], video[0]['height']) > 1920):
            raise ValueError()
        return video[0]['width'], video[0]['height']
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        raise ValidationError({'file': 'The video must be a silent H.264 MP4, 6–8 seconds long, at least 500 px and at most 1920 px.'}) from None
