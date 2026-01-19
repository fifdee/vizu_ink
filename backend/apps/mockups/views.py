"""
Views for mockups app.
"""
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter
from django.db import models

from .models import Mockup, GenerationTask, TaskStatistic
from .serializers import (
    MockupSerializer,
    MockupCreateSerializer,
    MockupListSerializer,
    PublicMockupSerializer,
    MockupLayer
)
from .permissions import (
    IsOwnerOrAdminOrPublicReadOnly,
    IsAdminOrReadOnly,
    IsOwnerOrAdminOrPublicReadOnly,
    IsAdminOrReadOnly,
    IsOwnerOrAdmin,
    IsAdmin
)


class PublicMockupViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = PublicMockupSerializer
    permission_classes = [permissions.AllowAny]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['creator']
    search_fields = ['tags']
    ordering = ['-created_at']

    def get_queryset(self):
        queryset = Mockup.objects.filter(is_public=True, status='approved')
        
        # Optimize for N+1 queries
        queryset = queryset.select_related('creator').prefetch_related('layers')
        
        # Prefetch favorites for is_favorited check (only if user is authenticated)
        if self.request.user.is_authenticated:
            queryset = queryset.prefetch_related('favorites')
        
        favorites_only = self.request.query_params.get('favorites_only')
        if favorites_only == 'true' and self.request.user.is_authenticated:
            queryset = queryset.filter(favorites=self.request.user)
        return queryset

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def toggle_favorite(self, request, pk=None):
        mockup = self.get_object()
        user = request.user
        if user in mockup.favorites.all():
            mockup.favorites.remove(user)
            return Response({'status': 'removed', 'is_favorited': False})
        else:
            mockup.favorites.add(user)
            return Response({'status': 'added', 'is_favorited': True})

    def list(self, request, *args, **kwargs):
        if request.user.is_anonymous:
            # For anonymous users, limit to latest 6
            queryset = self.filter_queryset(self.get_queryset())
            page = queryset[:6]
            serializer = self.get_serializer(page, many=True)
            return Response({'results': serializer.data, 'next': None, 'previous': None})
        return super().list(request, *args, **kwargs)


class MockupViewSet(viewsets.ModelViewSet):
    queryset = Mockup.objects.all()
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['is_public', 'creator']
    search_fields = ['tags']
    ordering_fields = ['created_at']
    ordering = ['-created_at']

    def get_serializer_class(self):
        if self.action == 'create':
            return MockupCreateSerializer
        elif self.action == 'list':
            return MockupListSerializer
        return MockupSerializer

    def get_permissions(self):
        if self.action == 'create':
            permission_classes = [permissions.IsAuthenticated]
        elif self.action in ['update', 'partial_update', 'destroy']:
            permission_classes = [IsOwnerOrAdmin]
        elif self.action in ['list', 'retrieve']:
            permission_classes = [permissions.IsAuthenticated]
        else:
            permission_classes = [IsAdminOrReadOnly]

        return [permission() for permission in permission_classes]

    def get_queryset(self):
        # "Mockup templates page should show only templates created by given user"
        return Mockup.objects.filter(creator=self.request.user)

    def perform_create(self, serializer):
        user = self.request.user
        role = getattr(user, 'profile', None) and user.profile.role
        
        is_public = serializer.validated_data.get('is_public', False)
        status_val = 'pending'

        if role == 'user_free':
            is_public = True # Force public for free users
        
        if role == 'admin':
            status_val = 'approved'
        else:
            # Paid users or Free users
            if is_public:
                status_val = 'pending'
            else:
                status_val = 'approved' # Private templates are auto-approved (or just don't need approval)
        
        serializer.save(creator=user, is_public=is_public, status=status_val)

    def perform_update(self, serializer):
        user = self.request.user
        role = getattr(user, 'profile', None) and user.profile.role
        instance = serializer.instance

        # Prevent non-admins from editing approved public templates
        if instance.status == 'approved' and instance.is_public and role != 'admin':
            raise permissions.PermissionDenied("You cannot edit an approved public template.")

        is_public = serializer.validated_data.get('is_public', instance.is_public)
        status_val = instance.status

        if role == 'user_free':
            is_public = True
        
        # If changing to public, or editing a public template, reset to pending (unless admin)
        if is_public and role != 'admin':
             status_val = 'pending'
        
        if role == 'admin' and is_public:
             # Admin edits keep approved status or can be set explicitly
             pass

        serializer.save(is_public=is_public, status=status_val)

    def perform_destroy(self, instance):
        user = self.request.user
        role = getattr(user, 'profile', None) and user.profile.role
        
        if instance.status == 'approved' and instance.is_public and role != 'admin':
            raise permissions.PermissionDenied("You cannot delete an approved public template.")
        
        instance.delete()


class AdminMockupViewSet(viewsets.ModelViewSet):
    queryset = Mockup.objects.all()
    permission_classes = [IsAdmin]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['is_public', 'creator']
    search_fields = ['tags']
    ordering_fields = ['created_at']
    ordering = ['-created_at']

    def get_serializer_class(self):
        if self.action == 'create':
            return MockupCreateSerializer
        elif self.action == 'list':
            return MockupListSerializer
        return MockupSerializer

    def get_queryset(self):
        # Exclude rejected templates from listing - they remain visible only to their authors
        return Mockup.objects.exclude(status='rejected')


    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def partial_update(self, request, *args, **kwargs):
        return super().partial_update(request, *args, **kwargs)


import requests
import boto3
import json
import uuid
import threading
import base64
import random
from io import BytesIO
from PIL import Image
from django.conf import settings
from rest_framework.views import APIView


def enhance_prompt_with_gemini(base_prompt):
    """
    Use Google Gemini to enhance a basic prompt into a detailed, professional mockup-ready prompt.
    Returns an enhanced prompt string with varied styles.
    """
    if not settings.GOOGLE_GEMINI_API_KEY:
        print("GOOGLE_GEMINI_API_KEY not configured, returning original prompt")
        return base_prompt
    
    try:
        from google import genai
        
        client = genai.Client(api_key=settings.GOOGLE_GEMINI_API_KEY)
        
        # Randomly select a style direction for variety
        styles = [
            "professional magazine editorial style with clean, polished look",
            "cheerful and colorful lifestyle photography with warm, inviting atmosphere",
            "minimalist modern aesthetic with clean backgrounds and soft shadows",
            "vibrant commercial photography with dynamic energy",
            "cozy lifestyle scene with natural, authentic feel",
            "high-end luxury brand aesthetic with sophisticated lighting",
            "casual everyday lifestyle with relatable, approachable vibe"
        ]
        selected_style = random.choice(styles)
        
        system_instruction = f"""You are an AI assistant that enhances basic product mockup prompts into detailed, professional image generation prompts.

Your task is to take a simple description and expand it into a comprehensive, detailed prompt suitable for AI image generation.

CRITICAL REQUIREMENTS:
1. PRODUCT COLOR: The product (t-shirt, mug, poster, etc.) MUST always be described as BLANK WHITE - no prints, logos, or graphics. This is essential because we need a clean surface for mockup overlays.

2. INCLUDE ALL THESE ELEMENTS:
   - Product type and material (e.g., "soft cotton white t-shirt", "ceramic white mug")
   - If people are present: ethnicity/race (e.g., African American, Caucasian, Asian, Hispanic, Mixed), approximate age, gender, body type, expression
   - Lighting setup (e.g., "soft natural window light from the left", "studio three-point lighting", "golden hour sunlight")
   - Camera settings feel (e.g., "shallow depth of field", "85mm portrait lens perspective", "wide angle shot")
   - Background/environment details
   - Overall mood and atmosphere

3. STYLE DIRECTION FOR THIS PROMPT: {selected_style}

4. OUTPUT: Return ONLY the enhanced prompt text, nothing else. No explanations, no JSON, just the prompt.

5. QUALITY MARKERS: Include "high quality", "photorealistic", "4K resolution", "no watermarks" at the end.

Example input: "white t-shirt on a woman"
Example output: "A young Caucasian woman in her late 20s with wavy brown hair, wearing a soft cotton blank white t-shirt, standing casually with hands in jean pockets. She has a warm, genuine smile. Shot in a bright, airy loft studio with large windows, soft natural daylight streaming from the left creating gentle shadows. The background shows blurred exposed brick walls and green plants. Shallow depth of field, 85mm portrait lens perspective, eye-level framing from mid-thigh up. Clean printable area on the t-shirt with no text or graphics. High quality, photorealistic, 4K resolution, no watermarks."
"""

        full_prompt = f"{system_instruction}\n\nEnhance this basic mockup prompt: {base_prompt}"
        
        response = client.models.generate_content(
            model="gemini-3-flash-preview",
            contents=full_prompt,
        )
        
        enhanced_prompt = response.text.strip()
        print(f"[Gemini] Enhanced prompt: {enhanced_prompt}")
        return enhanced_prompt
        
    except Exception as e:
        print(f"Gemini prompt enhancement error: {e}")
        # Fall back to original prompt if enhancement fails
        return base_prompt


def describe_image_for_mockup(image_base64):
    """
    Use Nova Lite vision to describe an image for mockup generation.
    Returns a prompt string suitable for image generation.
    """
    try:
        bedrock = boto3.client(
            service_name='bedrock-runtime',
            region_name=settings.AWS_REGION_NAME,
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY
        )

        system_prompt = """You are an AI assistant that creates PRECISE image descriptions for AI image generation to recreate similar compositions.

CRITICAL: Your description must enable an AI image generator to create an image that closely matches the EXACT composition, framing, and pose of the original.

Describe with EXTREME SPECIFICITY:

1. FRAMING & CROPPING:
   - What parts of the subject are visible/cut off? (e.g., "cropped at mid-thigh", "head cropped above eyes", "full body visible")
   - How much of the frame does the subject fill? (e.g., "subject fills 80% of frame height")
   - Is it a close-up, medium shot, or full shot?

2. POSE & BODY POSITION:
   - Exact arm positions (e.g., "arms hanging at sides", "hands in front pockets", "arms bent at elbows")
   - Body orientation (facing camera, 3/4 turn, side profile)
   - Weight distribution and stance

3. PRODUCT DETAILS:
   - Product type (t-shirt, mug, etc.)
   - Describe as WHITE or blank - no text, logos, or graphics. If the product is light-colored (cream, beige, off-white, light gray), describe it as "white".
   - Fit/style (slim fit, oversized, etc.)

4. BACKGROUND & LIGHTING:
   - Background type and color
   - Lighting direction and quality
   - Overall mood

5. CAMERA:
   - Angle (eye level, slightly above, below)
   - Distance from subject

Output a SINGLE detailed paragraph optimized for AI image generation.
Do NOT mention any text, logos, or graphics on the product."""

        # Nova Lite with vision
        model_id = "amazon.nova-lite-v1:0"
        
        body = json.dumps({
            "inferenceConfig": {
                "max_new_tokens": 500
            },
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {
                            "image": {
                                "format": "png",
                                "source": {"bytes": image_base64}
                            }
                        },
                        {
                            "text": "Describe this product mockup image for AI image generation."
                        }
                    ]
                }
            ],
            "system": [{"text": system_prompt}]
        })

        response = bedrock.invoke_model(
            modelId=model_id,
            body=body
        )

        response_body = json.loads(response.get('body').read())
        description = response_body.get('output', {}).get('message', {}).get('content', [])[0].get('text', '').strip()
        
        return description

    except Exception as e:
        print(f"Image description error: {e}")
        raise Exception(f"Failed to analyze image: {str(e)}")


def resize_image_for_vision(image_base64, max_size=768):
    """
    Resize image to max dimensions while maintaining aspect ratio.
    Returns base64 string (without data URI prefix).
    """
    try:
        # Decode base64
        if ',' in image_base64:
            image_base64 = image_base64.split(',')[1]
        
        image_data = base64.b64decode(image_base64)
        img = Image.open(BytesIO(image_data))
        
        # Convert to RGB if necessary
        if img.mode in ('RGBA', 'P'):
            img = img.convert('RGB')
        
        # Resize if larger than max_size
        if max(img.width, img.height) > max_size:
            ratio = max_size / max(img.width, img.height)
            new_size = (int(img.width * ratio), int(img.height * ratio))
            img = img.resize(new_size, Image.LANCZOS)
        
        # Encode back to base64
        buffer = BytesIO()
        img.save(buffer, format='PNG')
        return base64.b64encode(buffer.getvalue()).decode('utf-8')
        
    except Exception as e:
        print(f"Image resize error: {e}")
        raise Exception(f"Failed to process image: {str(e)}")


def process_generation_task(task_id, prompt, turnstile_token, remote_ip):
    try:
        task = GenerationTask.objects.get(id=task_id)
        task.status = 'PROCESSING'
        task.save()

        # 1. Verify Turnstile
        verify_url = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
        verify_data = {
            'secret': settings.TURNSTILE_SECRET_KEY,
            'response': turnstile_token,
            'remoteip': remote_ip
        }
        try:
            verify_res = requests.post(verify_url, data=verify_data).json()
            if not verify_res.get('success'):
                task.status = 'FAILED'
                task.error_message = 'Turnstile verification failed.'
                task.save()
                return
        except Exception as e:
            task.status = 'FAILED'
            task.error_message = f'Turnstile error: {str(e)}'
            task.save()
            return

        # 2. AWS Nova Micro - Prompt Verification & Refactoring
        try:
            bedrock = boto3.client(
                service_name='bedrock-runtime',
                region_name=settings.AWS_REGION_NAME,
                aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
                aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY
            )

            system_prompt = """
You are an AI assistant that refines prompts for generating product mockups.
Your goal is to REWRITE the user's prompt to ensure the generated image is suitable for a mockup template.

Rules for REWRITING the prompt:
1. The image MUST contain a product suitable for placing a design. Examples:
   - Apparel: T-shirt Mockup, Hoodie Mockup, Sweatshirt Mockup, Tote Bag Mockup, Cap Mockup, Socks Mockup, Leggings Mockup, etc.
   - Devices: iPhone Mockup, MacBook Mockup, iPad Mockup, Smartwatch Mockup, Multi-Device Scene, etc.
   - Print: Business Card Mockup, Flyer Mockup, Book Cover Mockup, Magazine Mockup, Sticker Mockup, Notebook Mockup, etc.
   - Home: Wall Art Mockup, Mug Mockup, Pillow Mockup, Bedding Mockup, Candle Mockup, etc.
   - Packaging: Box Mockup, Bottle Mockup, Cosmetic Jar Mockup, Pouch Mockup, Can Mockup, etc.
   - Outdoor: Billboard Mockup, Bus Stop Mockup, Signage Mockup, Vehicle Wrap Mockup, etc.
2. People wearing or holding the product ARE allowed.
3. Custom backgrounds ARE allowed.
4. If the user's prompt is completely unrelated to a product mockup (e.g., "a cat in space" with no product), return JSON: {"refactored_prompt": "REJECT: <reason>"}.
5. YOU MUST MODIFY the prompt to enforce these specific visual requirements:

   A. IF ELECTRONICS (Screens):
      - EXPLICITLY ADD: "The device screen is blank pure white (#FFFFFF) with no content."
      - EXPLICITLY ADD: "The device body is realistic."
      
   B. IF MERCHANDISE (Apparel, Print, Packaging):
      - EXPLICITLY ADD: "The product material is blank white."
   
   C. GENERAL REQUIREMENTS (ADD THESE):
      - "Clean printable area, no existing text, logos, graphics or watermarks."
      - "High quality, photorealistic, 4k."
      - CRITICAL: Scanning for conflicting color descriptions. If the prompt contains "cream", "beige", "off-white", "grey" or similar descriptions for the PRODUCT, YOU MUST REMOVE THEM and replace with "white".
      - CRITICAL: REMOVE ALL DESCRIPTIONS OF ARTWORK, PRINTS, OR CONTENT ON THE PRODUCT.
      - Example 1: Remove "featuring a bouquet of flowers", "depicts a minimalist line drawing", "with a logo".
      - Example 2: The result must simply be "white canvas", "white t-shirt", "blank white mug".
      - Example: Change "cream-colored sweatshirt" to "white sweatshirt". Change "beige hoodie" to "white hoodie".

6. MASKING PRODUCTS:
   - You must ALSO generate a "masking_products" list.
   - This list will be used to generate a SECOND image where the product(s) color is changed.
   - This allows us to auto-generate a mask.
   
   A. FOR ELECTRONICS (Devices with screens):
      - CRITICALLY IMPORTANT: The masking_products MUST target ONLY the "screen". NEVER target the "iPhone", "laptop" or "device" itself.
      - WRONG: "iPhone 16"
      - CORRECT: "screen"
      - Example: If original is "laptop on desk", masking_products should be "screen".

   B. FOR MERCHANDISE (All other products):
      - Target the product material itself.
      - CRITICAL FOR WALL ART: If the product is a frame, poster, or wall art, the masking_products MUST BE "canvas" only. DO NOT include "frame".
      - Example 1: If original is "t-shirt", masking_products should be "t-shirt".
      - Example 2: If original is "framed poster", masking_products should be "canvas". (NEVER "frame, canvas")
      - Example 3: If original is "mug", masking_products should be "mug".

   C. COMBINED (More than one product):
      - Make a comma-separated list of used products.
      - Example 1: If original is "t-shirt and mug", masking_products should be "t-shirt, mug".
      - Example 2: If original is "wall art and mug", masking_products should be "canvas, mug".
      - Example 3: If original is "skirt and t-shirt", masking_products should be "skirt, t-shirt".

   - CRITICAL: The masking_products should NOT contain the full scene description. It should only contain the products.
   - WRONG: "A smiling woman wearing a white t-shirt... T-shirt"
   - CORRECT: "t-shirt"

7. OUTPUT FORMAT:
   - You MUST return a VALID JSON object.
   - Keys: "refactored_prompt", "masking_products".
"""

            messages = [
                {
                    "role": "user", 
                    "content": [{"text": f"{prompt}"}]
                }
            ]

            model_id = "amazon.nova-lite-v1:0" 
            
            body = json.dumps({
                "inferenceConfig": {
                    "max_new_tokens": 1000
                },
                "messages": messages,
                "system": [{"text": system_prompt}]
            })

            response = bedrock.invoke_model(
                modelId=model_id,
                body=body
            )
            
            response_body = json.loads(response.get('body').read())
            output_text = response_body.get('output', {}).get('message', {}).get('content', [])[0].get('text', '').strip()
            
            # Extract JSON
            import re
            json_match = re.search(r'\{.*\}', output_text, re.DOTALL)
            if json_match:
                try:
                    data = json.loads(json_match.group(0))
                    refactored_prompt = data.get('refactored_prompt')
                    masking_products = data.get('masking_products')
                except:
                    print('JSON parsing failed')
            else:
                 print('No JSON found in response')

            if refactored_prompt.startswith("REJECT:"):
                task.status = 'FAILED'
                task.error_message = refactored_prompt
                task.save()
                return
            
            task.refactored_prompt = refactored_prompt
            print(f'Refactored prompt: {refactored_prompt}')            
            task.masking_products = masking_products
            print(f'Masking products: {masking_products}')
            task.save()

        except Exception as e:
            print(f"AWS Bedrock Error: {e}")
            task.status = 'FAILED'
            task.error_message = f'AI Verification failed: {str(e)}'
            task.save()
            return

        # 3. Runware - Image Generation
        try:
            runware_url = "https://api.runware.ai/v1"
            
            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {settings.RUNWARE_API_KEY}"
            }
            
            rw_body = [
                {
                    "taskType": "imageInference",
                    "taskUUID": str(uuid.uuid4()),
                    "modelId": "runware:z-image@turbo", 
                    "positivePrompt": refactored_prompt,
                    "steps": 9,
                    "CFGScale": 0,
                    "width": 1024,
                    "height": 1024,
                    "numberResults": 1
                }
            ]

            rw_res = requests.post(f"{runware_url}", json=rw_body, headers=headers).json()
            
            if 'data' in rw_res and len(rw_res['data']) > 0:
                image_url = rw_res['data'][0].get('imageURL')
                task.image_url = image_url
                task.status = 'COMPLETED'
                task.save()
            elif 'errors' in rw_res:
                 task.status = 'FAILED'
                 task.error_message = f"Runware Error: {rw_res['errors'][0]['message']}"
                 task.save()
            else:
                 task.status = 'FAILED'
                 task.error_message = 'Failed to generate image (No data returned)'
                 task.save()

        except Exception as e:
            task.status = 'FAILED'
            task.error_message = f'Image Generation failed: {str(e)}'
            task.save()

    except Exception as e:
        # Catch-all for any other errors (e.g. DB connection)
        try:
            task = GenerationTask.objects.get(id=task_id)
            task.status = 'FAILED'
            task.error_message = f'Internal Error: {str(e)}'
            task.save()
        except:
            pass # If we can't save to DB, just fail silently or log


class GenerateImageAPIView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        prompt = request.data.get('prompt')
        reference_image = request.data.get('reference_image')  # base64
        reference_image_url = request.data.get('reference_image_url')
        turnstile_token = request.data.get('turnstile_token')
        enhance_prompt = request.data.get('enhance_prompt', False)  # New parameter

        if not turnstile_token:
            return Response({'error': 'Turnstile token is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Must have either prompt or reference image
        if not prompt and not reference_image and not reference_image_url:
            return Response({'error': 'Prompt or reference image is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # If reference image provided, describe it to get a prompt
        if reference_image or reference_image_url:
            try:
                image_base64 = None
                
                if reference_image:
                    # Direct base64 upload
                    image_base64 = resize_image_for_vision(reference_image)
                elif reference_image_url:
                    # Fetch from URL
                    img_response = requests.get(reference_image_url, timeout=10)
                    if img_response.status_code != 200:
                        return Response({'error': 'Failed to fetch reference image from URL.'}, status=status.HTTP_400_BAD_REQUEST)
                    image_base64 = base64.b64encode(img_response.content).decode('utf-8')
                    image_base64 = resize_image_for_vision(image_base64)
                
                # Describe the image using Nova Lite
                prompt = describe_image_for_mockup(image_base64)
                print(f'Described image: {prompt}')
                
            except Exception as e:
                return Response({'error': f'Failed to process reference image: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)
        
        elif enhance_prompt and prompt:
            # Enhance the custom prompt using Gemini (only for text prompts, not reference images)
            print(f'[Gemini] Enhancing prompt: {prompt}')
            prompt = enhance_prompt_with_gemini(prompt)

        # Create Task
        task = GenerationTask.objects.create(prompt=prompt)
        
        # Start Background Thread
        remote_ip = request.META.get('REMOTE_ADDR')
        thread = threading.Thread(target=process_generation_task, args=(task.id, prompt, turnstile_token, remote_ip))
        thread.start()

        return Response({'task_id': task.id}, status=status.HTTP_202_ACCEPTED)


class GetGenerationStatusAPIView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, task_id):
        try:
            task = GenerationTask.objects.get(id=task_id)
            return Response({
                'status': task.status,
                'image_url': task.image_url,
                'refactored_prompt': task.refactored_prompt,
                'masking_products': task.masking_products,
                'error': task.error_message
            })
        except GenerationTask.DoesNotExist:
            return Response({'error': 'Task not found'}, status=status.HTTP_404_NOT_FOUND)


class GenerateTagsAPIView(APIView):
    """
    Analyzes the mockup image using Bedrock Nova Lite to generate:
    1. Tags
    2. SEO Title
    3. SEO Description
    4. Auto-generated Slug
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        mockup_id = request.data.get('mockup_id')
        if not mockup_id:
            return Response({'error': 'Mockup ID is required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            mockup = Mockup.objects.get(id=mockup_id)
        except Mockup.DoesNotExist:
            return Response({'error': 'Mockup not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not mockup.base_image_path:
             return Response({'error': 'Mockup has no base image.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Read image from R2
            s3 = boto3.client(
                's3',
                endpoint_url=settings.R2_ENDPOINT_URL,
                aws_access_key_id=settings.R2_ACCESS_KEY_ID,
                aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
                config=boto3.session.Config(signature_version='s3v4'),
                region_name='auto'
            )

            try:
                response = s3.get_object(Bucket=settings.R2_BUCKET_NAME, Key=mockup.base_image_path)
                image_data = response['Body'].read()
            except Exception as e:
                return Response({'error': f'Failed to fetch image from R2: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            import base64
            encoded_image = base64.b64encode(image_data).decode('utf-8')
            
            # Get format from request or extension
            ext = request.data.get('image_format')
            if not ext:
                import os
                ext = os.path.splitext(mockup.base_image_path)[1].lower().replace('.', '')
            
            if ext == 'jpg': ext = 'jpeg'
            if ext not in ['jpeg', 'png', 'gif', 'webp']: ext = 'jpeg' # Fallback

            bedrock = boto3.client(
                service_name='bedrock-runtime',
                region_name=settings.AWS_REGION_NAME,
                aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
                aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY
            )

            user_prompt = """
            Analyze this product mockup image to generate SEO metadata for a "Mockup Generator" website.
            
            IMPORTANT: This image may contain MULTIPLE products (e.g., a person wearing a t-shirt while holding a mug). 
            Carefully identify ALL distinct products that could have designs printed on them and include tags for EACH product.
            
            Return a JSON object with the following fields:
            1. "tags": A comprehensive list of 15-25 relevant keywords covering ALL products seen. For each product include its type, style, color, material. Also include general terms like the setting, mood, and use cases. Example for an image with t-shirt AND mug: ["t-shirt", "tee", "apparel", "mug", "cup", "drinkware", "coffee", "combo", "bundle", "white", "casual", "lifestyle", "model", "POD", "print on demand", "dropshipping", "mockup"]. Be thorough and include every distinct product.
            2. "seo_title": A catchy, SEO-friendly title mentioning ALL main products. Max 60 chars. Example: "T-Shirt and Mug Mockup Bundle - Lifestyle Scene"
            3. "seo_description": A description for search results covering all products shown. Max 160 chars.
            
            Ensure the output is valid JSON. Do not include markdown formatting like ```json.
            """

            # Nova Lite model ID
            model_id = "amazon.nova-lite-v1:0"
            
            # Prepare payload
            def get_payload(fmt):
                return json.dumps({
                    "inferenceConfig": {
                        "max_new_tokens": 1000
                    },
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"image": {"format": fmt, "source": {"bytes": encoded_image}}},
                                {"text": user_prompt}
                            ]
                        }
                    ]
                })

            try:
                response = bedrock.invoke_model(
                    modelId=model_id,
                    body=get_payload(ext)
                )
            except bedrock.exceptions.ValidationException as e:
                # Handle format mismatch logic
                error_msg = str(e)
                if "detected file MIME type" in error_msg:
                    import re
                    match = re.search(r"detected file MIME type image/(\w+)", error_msg)
                    if match:
                        detected_ext = match.group(1)
                        if detected_ext == 'jpg': detected_ext = 'jpeg'
                        print(f"Format mismatch detected. Retrying with {detected_ext}...")
                        response = bedrock.invoke_model(
                            modelId=model_id,
                            body=get_payload(detected_ext)
                        )
                    else:
                        raise e
                else:
                    raise e

            response_body = json.loads(response.get('body').read())
            content_text = response_body.get('output', {}).get('message', {}).get('content', [])[0].get('text', '').strip()
            
            # Remove potential markdown code blocks
            if content_text.startswith('```json'):
                content_text = content_text[7:]
            if content_text.endswith('```'):
                content_text = content_text[:-3]
            
            data = json.loads(content_text.strip())
            
            tags = data.get('tags', [])
            seo_title = data.get('seo_title', '')
            seo_description = data.get('seo_description', '')
            
            # Save to Mockup
            mockup.tags = tags
            mockup.seo_title = seo_title
            mockup.seo_description = seo_description
            mockup.save() # This will trigger slug generation

            return Response({
                'tags': tags,
                'seo_title': seo_title,
                'seo_description': seo_description,
                'slug': mockup.slug
            })

        except Exception as e:
            print(f"SEO Data Generation Error: {e}")
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PublicMockupDetailView(APIView):
    """
    Public API to retrieve single mockup details by ID or Slug.
    Used for the Public Template Page (SEO).
    """
    permission_classes = [permissions.AllowAny]

    def get(self, request, identifier):
        try:
            # Try by ID (integer)
            if identifier.isdigit():
                mockup = Mockup.objects.get(id=int(identifier), is_public=True, status='approved')
            else:
                # Try by Slug
                mockup = Mockup.objects.get(slug=identifier, is_public=True, status='approved')
        except Mockup.DoesNotExist:
            print(f"Template not found for identifier: {identifier}. Returning 404.")
            return Response({'error': 'Template not found.'}, status=status.HTTP_404_NOT_FOUND)

        # Build response with all necessary data for display & generating
        
        # Helper to sign URLs
        def sign_if_path(path):
            if not path: return None
            # If it's already a full URL, return it
            if path.startswith('http'): return path
            # Otherwise sign it
            # Otherwise sign it
            from apps.common.utils.r2 import generate_presigned_get_url
            return generate_presigned_get_url(path)

        data = {
            'id': mockup.id,
            'slug': mockup.slug,
            'title': mockup.seo_title or f"Mockup #{mockup.id}",
            'description': mockup.seo_description,
            'tags': mockup.tags,
            'image_url': sign_if_path(mockup.upscaled_base_image_path) or sign_if_path(mockup.medium_base_image_path) or sign_if_path(mockup.base_image_path),
            'thumbnail_url': sign_if_path(mockup.thumbnail_path),
            'preview_thumbnail_url': sign_if_path(mockup.preview_thumbnail_path),
            'creator': {
                'username': mockup.creator.username,
                'id': mockup.creator.id
            },
            'created_at': mockup.created_at,
            'layers': [], # Don't really need layer config for viewing, but maybe for "Use Template"?
            # Actually, to "Use Template", the frontend just needs the ID to load into generator.
        }
        
        # Add basic layer info just in case
        for layer in mockup.layers.all():
            data['layers'].append({
                'order': layer.order,
                'type': layer.config_json.get('type', 'unknown')
            })

        return Response(data)
from apps.common.utils.r2 import generate_presigned_put_url

class UploadUrlView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        filename = request.query_params.get('filename')
        file_type = request.query_params.get('file_type')
        folder = request.query_params.get('folder', 'misc')

        if not filename or not file_type:
            return Response({'error': 'Filename and file_type are required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Generate unique key
        ext = filename.split('.')[-1]
        unique_filename = f"{uuid.uuid4()}.{ext}"
        key = f"mockups/{folder}/{unique_filename}"

        url = generate_presigned_put_url(key, file_type)
        
        if not url:
             return Response({'error': 'Failed to generate upload URL.'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({
            'url': url,
            'key': key
        })

from .upscale import process_upscale_task

class UpscaleMockupView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            mockup = Mockup.objects.get(pk=pk)
        except Mockup.DoesNotExist:
            return Response({'error': 'Mockup not found'}, status=status.HTTP_404_NOT_FOUND)

        # Check permissions - only owner or admin? Or is it okay for public? 
        # Requirement says "upscaling should be initialized after opening mask editor".
        # If the user opens the mask editor, they are likely editing it.
        # But wait, public templates are read-only for normal users.
        # However, if they are using the Generator, they are just reading.
        # If they are in Mask Editor, they are effectively "configuring" it locally in memory unless they are the owner editing the actual template.
        # BUT the requirement says "base mockup image stored in R2 should be replaced". This implies modifying the PERMANENT record.
        # This should ONLY happen for the OWNER (or admin).
        
        # User prompt: "Upscaling should be initialized after opening mask editor... base mockup image stored in R2 should be replaced"
        # This implies we are upgrading the SOURCE template. 
        # So we should enforce ownership.
        
        if mockup.creator != request.user and not request.user.is_staff:
             return Response({'error': 'Permission denied. Only the owner can upscale this template.'}, status=status.HTTP_403_FORBIDDEN)

        if mockup.upscale_status == 'upscaled':
             return Response({'status': 'upscaled', 'message': 'Already upscaled'})
        
        if mockup.upscale_status == 'processing':
             # Check if stuck (e.g. last update was more than 5 minutes ago)
             from datetime import timedelta
             from django.utils import timezone
             
             # If updated_at is older than 5 minutes, assume stuck/dead thread and allow restart
             if mockup.updated_at < timezone.now() - timedelta(minutes=5):
                 print(f"Upscaling for Mockup {pk} seems stuck (processing since {mockup.updated_at}). Restarting.")
                 mockup.upscale_status = 'original' # Reset to allow process_upscale_task to proceed
                 mockup.save()
             else:
                 return Response({'status': 'processing', 'message': 'Upscaling in progress'})
             
        # Start background thread
        thread = threading.Thread(target=process_upscale_task, args=(mockup.id,))
        thread.start()
        
        return Response({'status': 'processing', 'message': 'Upscaling started'})


from .mask_generation import generate_and_split_masks
from apps.common.utils.r2 import upload_file_content

def process_auto_mask_task(mockup_id, masking_products):
    try:
        # Since this runs in a thread, we must handle connections carefully if needed
        # but Django usually handles thread connections fine.
        mockup = Mockup.objects.get(id=mockup_id)
        mockup.auto_mask_status = 'processing'
        mockup.save()

        if not mockup.base_image_path:
             print(f"Błąd: Mockup {mockup_id} nie ma obrazu bazowego")
             mockup.auto_mask_status = 'failed'
             mockup.save()
             return

        # 1. Download Base Image
        import tempfile
        import os
        import cv2
        
        with tempfile.TemporaryDirectory() as temp_dir:
            base_img_path = os.path.join(temp_dir, 'base.webp')
            
            # Fetch from R2
            s3 = boto3.client(
                's3',
                endpoint_url=settings.R2_ENDPOINT_URL,
                aws_access_key_id=settings.R2_ACCESS_KEY_ID,
                aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
                config=boto3.session.Config(signature_version='s3v4'),
                region_name='auto'
            )
            
            s3.download_file(settings.R2_BUCKET_NAME, mockup.base_image_path, base_img_path)

            # Signed URL for Runware (using original base image)
            signed_url = s3.generate_presigned_url(
                'get_object',
                Params={'Bucket': settings.R2_BUCKET_NAME, 'Key': mockup.base_image_path},
                ExpiresIn=3600
            )

            # 2. Call Runware Image Edit
            runware_url = "https://api.runware.ai/v1"
            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {settings.RUNWARE_API_KEY}"
            }
            
            print(f"DEBUG: Starting Auto-Mask for Mockup {mockup_id}")
            print(f"DEBUG: Masking Products: {masking_products}")
            print(f"DEBUG: Base Image URL (Upscaled locally): {signed_url}")

            # Split products into list for individual mask generation
            product_list = [p.strip() for p in masking_products.split(',') if p.strip()]
            print(f"DEBUG: Product list: {product_list}")

            # Function to generate mask for a single product
            def generate_mask_for_product(product, product_index):
                try:
                    rw_body = [
                        {
                            "taskType": "imageInference",
                            "numberResults": 1,
                            "outputFormat": "WEBP",
                            "width": 1024,
                            "height": 1024,
                            "includeCost": True,
                            "outputType": ["URL"],
                            "inputs": {
                                "referenceImages": [signed_url],
                            },
                            "safety": {"checkContent": False},
                            "providerSettings": {
                                "prunaai": {"turbo": True}
                            },
                            "model": "prunaai:2@1",
                            "positivePrompt": f"Change color of white areas of {product} to flat 2D silhouette, pure #00FF00 green, on pure #000000 black background.",
                            "taskUUID": str(uuid.uuid4())
                        }
                    ]

                    rw_res = requests.post(runware_url, json=rw_body, headers=headers).json()
                    
                    if 'data' not in rw_res or len(rw_res['data']) == 0:
                        print(f"DEBUG: Runware Error for {product}: {rw_res}")
                        return None
                    
                    variant_url = rw_res['data'][0].get('imageURL')
                    print(f"DEBUG: Variant URL for {product}: {variant_url}")
                    
                    # Download variant
                    variant_path = os.path.join(temp_dir, f'variant_{product_index}.webp')
                    r = requests.get(variant_url)
                    with open(variant_path, 'wb') as f:
                        f.write(r.content)
                    
                    # Generate masks for this product
                    masks_dir = os.path.join(temp_dir, f'masks_{product_index}')
                    os.makedirs(masks_dir, exist_ok=True)
                    
                    context = {
                        'tags': mockup.tags,
                        'products': product  # Single product
                    }
                    
                    mask_files = generate_and_split_masks(base_img_path, variant_path, masks_dir, context, upscale_needed=False)
                    
                    # Tag each mask with the product name
                    for mf in mask_files:
                        mf['product'] = product
                    
                    return mask_files
                    
                except Exception as e:
                    print(f"Error generating mask for {product}: {e}")
                    return None

            # Run mask generation for all products in parallel
            from concurrent.futures import ThreadPoolExecutor, as_completed
            
            all_mask_files = []
            
            with ThreadPoolExecutor(max_workers=len(product_list)) as executor:
                future_to_product = {
                    executor.submit(generate_mask_for_product, product, idx): product 
                    for idx, product in enumerate(product_list)
                }
                
                for future in as_completed(future_to_product):
                    product = future_to_product[future]
                    try:
                        result = future.result()
                        if result:
                            all_mask_files.extend(result)
                            print(f"DEBUG: Got {len(result)} mask(s) for {product}")
                    except Exception as e:
                        print(f"DEBUG: Exception for {product}: {e}")
            
            if not all_mask_files:
                print("No masks detected for any product")
                mockup.auto_mask_status = 'failed'
                mockup.layers.all().delete()
                mockup.save()
                return
            
            print(f"DEBUG: Total masks collected: {len(all_mask_files)}")
            
            try:
                # delete existing layers
                mockup.layers.all().delete()
                
                # 4. Upload Masks and Create Layers
                for i, mask_data in enumerate(all_mask_files):
                    mask_path = mask_data['path']
                    quad = mask_data['quad']
                    print_area = mask_data.get('print_area')
                    product_name = mask_data.get('product', '')
                    
                    # Upload
                    with open(mask_path, 'rb') as f:
                         file_content = f.read()
                    
                    key = f"mockups/masks/{uuid.uuid4()}.png"
                    upload_file_content(key, file_content, 'image/png')
                    
                    # Create Layer
                    default_config = {
                        "transform": {
                             "placement": "auto",
                             "displacementScale": 60,
                             "productColor": "#c36dbe",
                             "targetPoints": [val for p in quad for val in (p['x'], p['y'])],
                             "printArea": print_area
                        },
                        "mask": {
                             "edgeSoftness": 1.1,
                             "points": quad
                        }
                    }
                    
                    MockupLayer.objects.create(
                        mockup=mockup,
                        mask_image_path=key,
                        original_mask_image_path=key,
                        order=i,
                        config_json=default_config
                    )
                    print(f"DEBUG: Created layer {i} for product: {product_name}")
                
                mockup.auto_mask_status = 'completed'
                mockup.save()
                
            except Exception as e:
                print(f"Auto Mask Inner Error: {e}")
                mockup.auto_mask_status = 'failed'
                mockup.save()

    except Exception as e:
        print(f"Process Auto Mask Task Error: {e}")
        try:
             mockup = Mockup.objects.get(id=mockup_id)
             mockup.auto_mask_status = 'failed'
             mockup.save()
        except:
             pass

class AutoMaskAPIView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        mockup_id = request.data.get('mockup_id')
        masking_products = request.data.get('masking_products')
        
        if not mockup_id or not masking_products:
             return Response({'error': 'Mockup ID and masking products are required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
             mockup = Mockup.objects.get(id=mockup_id)
        except Mockup.DoesNotExist:
             return Response({'error': 'Mockup not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not mockup.base_image_path:
             return Response({'error': 'Mockup has no base image.'}, status=status.HTTP_400_BAD_REQUEST)

        if mockup.auto_mask_status == 'processing':
            return Response({'status': 'processing', 'message': 'Auto-masking is already in progress'}, status=status.HTTP_202_ACCEPTED)

        # Check template limit before processing
        user = request.user
        if hasattr(user, 'profile'):
            can_create, remaining = user.profile.check_template_limit()
            if not can_create:
                limit, period = user.profile.template_limit
                return Response({
                    'error': f'Template limit reached ({limit}/{period}). Please upgrade your plan.',
                    'limit_reached': True
                }, status=status.HTTP_403_FORBIDDEN)
            # Increment count after passing the check
            user.profile.increment_template_count()

        # Start background thread
        thread = threading.Thread(target=process_auto_mask_task, args=(mockup.id, masking_products))
        thread.start()
        
        return Response({'status': 'processing', 'message': 'Auto-masking started'}, status=status.HTTP_202_ACCEPTED)


class RecordStatisticAPIView(APIView):
    """
    Record a task timing statistic.
    POST /api/statistics/
    Body: { "task_type": "prompt_enhance"|"image_generation"|"auto_mask", "duration_seconds": float }
    """
    permission_classes = [permissions.AllowAny]
    
    def post(self, request):
        task_type = request.data.get('task_type')
        duration = request.data.get('duration_seconds')
        
        valid_types = [t[0] for t in TaskStatistic.TASK_TYPES]
        if task_type not in valid_types:
            return Response({'error': f'Invalid task_type. Must be one of: {valid_types}'}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            duration = float(duration)
            if duration < 0:
                raise ValueError()
        except (TypeError, ValueError):
            return Response({'error': 'duration_seconds must be a positive number'}, status=status.HTTP_400_BAD_REQUEST)
        
        TaskStatistic.objects.create(task_type=task_type, duration_seconds=duration)
        return Response({'status': 'recorded'}, status=status.HTTP_201_CREATED)


class GetStatisticMedianAPIView(APIView):
    """
    Get median duration for last 25 records of a task type.
    GET /api/statistics/median/<task_type>/
    """
    permission_classes = [permissions.AllowAny]
    
    def get(self, request, task_type):
        valid_types = [t[0] for t in TaskStatistic.TASK_TYPES]
        if task_type not in valid_types:
            return Response({'error': f'Invalid task_type. Must be one of: {valid_types}'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Get last 25 records
        records = TaskStatistic.objects.filter(task_type=task_type).order_by('-created_at')[:25]
        durations = [r.duration_seconds for r in records]
        
        if not durations:
            return Response({'median': None, 'count': 0})
        
        # Calculate median
        sorted_durations = sorted(durations)
        n = len(sorted_durations)
        if n % 2 == 0:
            median = (sorted_durations[n//2 - 1] + sorted_durations[n//2]) / 2
        else:
            median = sorted_durations[n//2]
        
        return Response({'median': round(median, 1), 'count': n})
