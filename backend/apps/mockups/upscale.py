import requests
import time
import io
import os
import json
from PIL import Image
from django.conf import settings
from .models import Mockup
from apps.common.utils.r2 import upload_file_content, generate_presigned_get_url, delete_object

REPLICATE_API_URL = "https://api.replicate.com/v1/predictions"
MODEL_VERSION = "mv-lab/swin2sr:a01b0512004918ca55d02e554914a9eca63909fa83a29ff0f115c78a7045574f"

def process_upscale_task(mockup_id):
    try:
        mockup = Mockup.objects.get(id=mockup_id)
        
        # If already upscaling or done, skip
        if mockup.upscale_status != 'original' and mockup.upscale_status != 'processing': 
            return
            
        mockup.upscale_status = 'processing'
        mockup.save()

        print(f"[Upscale] Starting for Mockup {mockup_id}...")

        if not settings.REPLICATE_API_KEY:
            raise Exception("REPLICATE_API_KEY is not set in settings.")

        # 1. Get Input URL (Presigned R2 URL)
        input_url = generate_presigned_get_url(mockup.base_image_path)
        if not input_url:
            raise Exception("Failed to generate input URL from R2")

        # 2. Call Replicate API
        headers = {
            "Authorization": f"Token {settings.REPLICATE_API_KEY}",
            "Content-Type": "application/json",
        }
        
        payload = {
            "version": MODEL_VERSION,
            "input": {
                "image": input_url,
                "task": "real_sr"
                #"scale": 4,
                #"face_enhance": False
            }
        }

        print(f"[Upscale] Sending request to Replicate...")
        response = requests.post(REPLICATE_API_URL, json=payload, headers=headers)
        if response.status_code != 201:
            raise Exception(f"Replicate API Error: {response.text}")
            
        prediction = response.json()
        get_url = prediction["urls"]["get"]
        print(f"[Upscale] Created Replicate prediction: {prediction.get('id')}")
        
        # 3. Poll for completion
        output_url = None
        start_time = time.time()
        max_duration = 300 # 5 minutes
        
        while True:
            time.sleep(2)
            if time.time() - start_time > max_duration:
                raise Exception("Upscaling timed out after 5 minutes")

            poll_res = requests.get(get_url, headers=headers)
            if poll_res.status_code != 200:
                print(f"[Upscale] Polling HTTP Error: {poll_res.text}")
                continue
                
            prediction = poll_res.json()
            status = prediction["status"]
            
            if status == "succeeded":
                output_url = prediction["output"]
                break
            elif status == "failed":
                raise Exception(f"Replicate Task Failed: {prediction.get('error')}")
            elif status == "canceled":
                raise Exception("Replicate Task Canceled")
                
            print(f"[Upscale] Status: {status} (logs: {prediction.get('logs', '')[-100:]})")

        print(f"[Upscale] Success! Result URL: {output_url}")

        # 4. Download Result
        img_res = requests.get(output_url)
        img_res.raise_for_status()
        
        # 5. Convert to WebP
        image = Image.open(io.BytesIO(img_res.content))
        
        output_io = io.BytesIO()
        image.save(output_io, format='WEBP', quality=96)
        output_content = output_io.getvalue()
        
        # 6. Upload to R2 (Upscaled Path)
        # Use a new path for the upscaled version
        original_path = mockup.base_image_path
        path_parts = os.path.splitext(original_path)
        # Naming convention: base_filename_upscaled.webp
        upscaled_path = f"{path_parts[0]}_upscaled.webp"
        
        print(f"[Upscale] Uploading WebP to {upscaled_path}, size: {len(output_content)} bytes")
        
        if upload_file_content(upscaled_path, output_content, 'image/webp'):
            # Update DB - Store in new field
            mockup.upscaled_base_image_path = upscaled_path
            mockup.upscale_status = 'upscaled'
            mockup.save()
            
            # We NO LONGER delete the old file, as we keep both.
            print(f"[Upscale] Complete for Mockup {mockup_id}")
            
        else:
            raise Exception("Failed to upload upscaled image to R2")

    except Exception as e:
        print(f"[Upscale] Error: {e}")
        try:
            m = Mockup.objects.get(id=mockup_id)
            m.upscale_status = 'failed' 
            m.save()
        except:
            pass
