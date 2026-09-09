import requests
import time
import os
from django.conf import settings
from .models import Mockup
from apps.common.utils.r2 import upload_file_content, generate_presigned_get_url

# FAL API Configuration
FAL_API_URL = "https://queue.fal.run/fal-ai/seedvr/upscale/image"

os.environ['FAL_KEY'] = settings.FAL_API_KEY

def process_upscale_task(mockup_id):
    try:
        mockup = Mockup.objects.get(id=mockup_id)
        
        # If already upscaling or done, skip
        if mockup.upscale_status != 'original' and mockup.upscale_status != 'processing': 
            return
            
        mockup.upscale_status = 'processing'
        mockup.save(update_fields=['upscale_status'])

        print(f"[Upscale] Starting (Fal.ai) for Mockup {mockup_id}...")

        # Use FAL_KEY from settings (Ensure it is added to settings.py if missing)
        api_key = getattr(settings, 'FAL_KEY', None) or os.environ.get('FAL_KEY')
        if not api_key:
            raise Exception("FAL_KEY is not set in settings or environment.")

        # 1. Get Input URL (Presigned R2 URL)
        input_url = generate_presigned_get_url(mockup.base_image_path)
        if not input_url:
            raise Exception("Failed to generate input URL from R2")

        # 2. Call Fal.ai API
        headers = {
            "Authorization": f"Key {api_key}",
            "Content-Type": "application/json",
        }
        
        # User requested exact payload structure
        payload = {
            "image_url": input_url,
            "upscale_mode": "factor",
            "upscale_factor": 4, # Target 4K from 1K
            "noise_scale": 0.1,
            "output_format": "webp"
        }

        print(f"[Upscale] Sending request to Fal.ai Queue...")
        response = requests.post(FAL_API_URL, json=payload, headers=headers)
        
        if response.status_code not in [200, 201]:
            raise Exception(f"Fal API Error: {response.text}")
            
        queue_data = response.json()
        request_id = queue_data.get("request_id")
        status_url = queue_data.get("status_url")
        response_url = queue_data.get("response_url")
        
        print(f"[Upscale] Queued Fal task: {request_id}")
        
        # 3. Poll for completion
        output_url = None
        start_time = time.time()
        max_duration = 300 # 5 minutes
        
        while True:
            time.sleep(2)
            if time.time() - start_time > max_duration:
                raise Exception("Upscaling timed out after 5 minutes")

            # Check Status
            status_res = requests.get(status_url, headers=headers)
            if status_res.status_code != 200:
                print(f"[Upscale] Polling HTTP Error: {status_res.text}")
                continue
                
            status_data = status_res.json()
            status = status_data.get("status")
            
            if status == "COMPLETED":
                # Fetch Result
                result_res = requests.get(response_url, headers=headers)
                if result_res.status_code != 200:
                    raise Exception(f"Failed to fetch Fal result: {result_res.text}")
                
                result_data = result_res.json()
                # Fal 'seedvr/upscale/image' typically returns { "image": { "url": "..." } } 
                # or just the image URL in some output formats check response.
                # Based on doc, it usually returns JSON.
                
                if "image" in result_data and "url" in result_data["image"]:
                    output_url = result_data["image"]["url"]
                elif "images" in result_data and len(result_data["images"]) > 0:
                     output_url = result_data["images"][0]["url"]
                else:
                    # Fallback check
                     print(f"[Upscale] Unexpected Result Structure: {result_data.keys()}")
                     output_url = result_data.get("image_url") # Try flat

                if not output_url:
                     raise Exception(f"Could not parse output URL from Fal response: {result_data}")
                
                break
                
            elif status == "FAILED":
                raise Exception(f"Fal Task Failed: {status_data.get('error')}")
            elif status == "IN_QUEUE":
                pass
            elif status == "IN_PROGRESS":
                # Optional: print logs
                # logs = status_data.get('logs', [])
                pass
                
            # print(f"[Upscale] Status: {status}")

        print(f"[Upscale] Success! Result URL: {output_url}")

        # 4. Download Result
        img_res = requests.get(output_url)
        img_res.raise_for_status()
        
        # Content is already WebP as requested
        output_content = img_res.content
        
        # 5. Upload to R2 (Upscaled Path)
        original_path = mockup.base_image_path
        path_parts = os.path.splitext(original_path)
        upscaled_path = f"{path_parts[0]}_upscaled.webp"
        
        print(f"[Upscale] Uploading WebP to {upscaled_path}, size: {len(output_content)} bytes")
        
        if upload_file_content(upscaled_path, output_content, 'image/webp'):
            # Update DB
            mockup.upscaled_base_image_path = upscaled_path
            mockup.upscale_status = 'upscaled'
            mockup.save(update_fields=['upscaled_base_image_path', 'upscale_status'])
            print(f"[Upscale] Complete for Mockup {mockup_id}")
        else:
            raise Exception("Failed to upload upscaled image to R2")

    except Exception as e:
        print(f"[Upscale] Error: {e}")
        try:
            m = Mockup.objects.get(id=mockup_id)
            m.upscale_status = 'failed' 
            m.save(update_fields=['upscale_status'])
        except:
            pass
