"""
Views for mockups app.
"""
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter

from .models import Mockup, MockupLayer, GenerationTask, TaskStatistic
from .serializers import (
    MockupSerializer,
    MockupCreateSerializer,
    MockupListSerializer,
    PublicMockupSerializer,
)
from .permissions import (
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
            
            # include_mine=true: Also include user's own mockups (any status)
            # This allows Generator to fetch public + own mockups in one call
            include_mine = self.request.query_params.get('include_mine')
            if include_mine == 'true':
                user_mockups = Mockup.objects.filter(creator=self.request.user)
                user_mockups = user_mockups.select_related('creator').prefetch_related('layers', 'favorites')
                # Combine: public approved + user's own (deduplicated by union)
                queryset = (queryset | user_mockups).distinct()
        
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
import re
import threading
import base64
import random
from io import BytesIO
from PIL import Image
from django.conf import settings
from rest_framework.views import APIView


def enhance_and_validate_prompt_with_gemini(base_prompt):
    """
    Use Google Gemini to:
    1. Enhance a basic prompt into a detailed, professional mockup-ready prompt
    2. Validate it's suitable for mockup generation
    3. Generate masking_products for auto-masking
    
    Returns a dict with 'enhanced_prompt' and 'masking_products', or None if rejected.
    """
    if not settings.GOOGLE_GEMINI_API_KEY:
        print("GOOGLE_GEMINI_API_KEY not configured, returning original prompt")
        return {
            'enhanced_prompt': base_prompt,
            'masking_products': None
        }
    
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
        
        system_instruction = f"""You are an AI assistant that prepares prompts for product mockup image generation.

Your task is to:
1. ENHANCE the user's basic description into a detailed, professional prompt
2. VALIDATE it's suitable for a mockup (reject if not)
3. IDENTIFY the correct products/surfaces for masking

## PROMPT ENHANCEMENT RULES:
- Add lighting details (studio, natural, golden hour, etc.)
- Add camera/lens perspective (shallow DoF, 85mm portrait, wide angle, etc.)
- Add atmosphere/mood descriptors
- If people are present: add ethnicity/race (e.g., African American, Caucasian, Asian, Hispanic), approximate age, gender, body type, expression
- CRITICAL: Products MUST be described as BLANK WHITE with no logos, text, or graphics
- CRITICAL: If the product is light-colored (cream, beige, off-white, light gray), describe it as "white" instead
- Add quality markers at the end: "high quality, photorealistic, 4K resolution, no watermarks"
- STYLE DIRECTION: {selected_style}

## MOCKUP VALIDATION:
Valid mockup products include:
- Apparel: T-shirt, Hoodie, Sweatshirt, Tote Bag, Cap, Socks, Leggings, etc.
- Devices: iPhone, MacBook, iPad, Smartwatch, Multi-Device scenes, etc.
- Print: Business Card, Flyer, Book Cover, Magazine, Sticker, Notebook, etc.
- Home: Wall Art, Mug, Pillow, Bedding, Candle, etc.
- Packaging: Box, Bottle, Cosmetic Jar, Pouch, Can, etc.
- Outdoor: Billboard, Bus Stop, Signage, Vehicle Wrap, etc.

Rules:
- People wearing/holding products ARE allowed
- Custom backgrounds ARE allowed
- If the request is completely unrelated to any product (e.g., "a cat in space" with no product), return: {{"enhanced_prompt": "REJECT: <reason>", "masking_products": null}}

## MASKING PRODUCTS - CRITICAL GUIDANCE:
This identifies WHAT SURFACES should change color for mask generation.
Target the APPLIQUÉABLE SURFACE where a design would be printed/applied, NOT the entire object.

### Specific Rules by Category:

**Apparel:**
- T-shirt → "t-shirt"
- Hoodie → "hoodie" 
- Sweatshirt → "sweatshirt"
- Tote Bag → "tote bag"
- Cap/Hat → "cap"
- Socks → "socks"
- Leggings → "leggings"

**Devices (CRITICAL - target SCREEN only, never the device):**
- iPhone/Phone → "screen"
- MacBook/Laptop → "screen"
- iPad/Tablet → "screen"
- Smartwatch → "watch face"
- Multi-Device → "screen" (for all screens)

**Print:**
- Business Card → "business card"
- Flyer → "flyer"
- Book Cover → "book cover"
- Magazine → "magazine cover"
- Sticker → "sticker"
- Notebook → "notebook cover"

**Home (CRITICAL for wall art - target canvas only, never frame):**
- Wall Art/Poster/Frame → "canvas" (NEVER include "frame")
- Mug → "mug body"
- Pillow → "pillow"
- Bedding → "bedding"
- Candle → "candle label"

**Packaging:**
- Box → "box surface"
- Bottle → "bottle label"
- Cosmetic Jar → "jar label"
- Pouch → "pouch surface"
- Can → "can surface"

**Outdoor (CRITICAL for vehicles - target paint surface, never entire vehicle):**
- Billboard → "billboard surface"
- Bus Stop Ad → "ad panel"
- Signage → "sign surface"
- Vehicle Wrap → "painted body panels" (NEVER "van", "car", "truck" - this would select entire vehicle including windows/wheels)

**Multiple Products:**
Use comma-separated list: "t-shirt, mug body"

## OUTPUT FORMAT:
Return ONLY valid JSON (no markdown, no code blocks):
{{"enhanced_prompt": "...", "masking_products": "..."}}
"""
        
        full_prompt = f"{system_instruction}\n\nEnhance and validate this mockup prompt: {base_prompt}"
        
        response = client.models.generate_content(
            model="gemini-3-flash-preview",
            contents=full_prompt,
        )
        
        result_text = response.text.strip()
        print(f"[Gemini] Raw response: {result_text}")
        
        # Extract JSON from response
        import re
        # Remove markdown code blocks if present
        if result_text.startswith('```'):
            result_text = re.sub(r'^```(?:json)?\s*', '', result_text)
            result_text = re.sub(r'\s*```$', '', result_text)
        
        json_match = re.search(r'\{.*\}', result_text, re.DOTALL)
        if json_match:
            data = json.loads(json_match.group(0))
            enhanced_prompt = data.get('enhanced_prompt', base_prompt)
            masking_products = data.get('masking_products')
            
            print(f"[Gemini] Enhanced prompt: {enhanced_prompt}")
            print(f"[Gemini] Masking products: {masking_products}")
            
            return {
                'enhanced_prompt': enhanced_prompt,
                'masking_products': masking_products
            }
        else:
            print(f"[Gemini] No JSON found in response, using as plain text")
            return {
                'enhanced_prompt': result_text,
                'masking_products': None
            }
        
    except Exception as e:
        print(f"Gemini prompt enhancement error: {e}")
        # Fall back to original prompt if enhancement fails
        return {
            'enhanced_prompt': base_prompt,
            'masking_products': None
        }




def analyze_reference_image_with_gemini(image_base64):
    """
    Use Gemini Vision to analyze a reference image and generate:
    1. An enhanced prompt describing the composition
    2. The masking_products for auto-masking
    
    Returns a dict with 'enhanced_prompt' and 'masking_products'.
    """
    if not settings.GOOGLE_GEMINI_API_KEY:
        raise Exception("GOOGLE_GEMINI_API_KEY not configured")
    
    try:
        from google import genai
        from google.genai import types
        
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
        
        system_instruction = f"""You are an AI assistant that analyzes product mockup images to generate prompts for AI image generation.

Your task is to:
1. ANALYZE the uploaded image to understand its composition, framing, pose, and products
2. CREATE an enhanced prompt that would recreate a SIMILAR image with a blank/white product
3. IDENTIFY the correct products/surfaces for masking

## IMAGE ANALYSIS - Describe with EXTREME SPECIFICITY:

**FRAMING & CROPPING:**
- What parts of the subject are visible/cut off? (e.g., "cropped at mid-thigh", "full body visible")
- How much of the frame does the subject fill?
- Close-up, medium shot, or full shot?

**POSE & BODY POSITION (if people present):**
- Exact arm positions, body orientation, stance
- Ethnicity/race, approximate age, gender, expression

**PRODUCT DETAILS:**
- Product type (t-shirt, mug, phone, vehicle, etc.)
- CRITICAL: Describe the product as BLANK WHITE regardless of actual color
- Fit/style details

**BACKGROUND & LIGHTING:**
- Background type and color
- Lighting direction and quality
- Overall mood

**CAMERA:**
- Angle (eye level, slightly above, below)
- Lens perspective feel

## PROMPT ENHANCEMENT:
- Add quality markers: "high quality, photorealistic, 4K resolution, no watermarks"
- Apply style direction: {selected_style}

## MASKING PRODUCTS - CRITICAL GUIDANCE:
Target the APPLIQUÉABLE SURFACE where a design would be printed/applied, NOT the entire object.

**Specific Rules:**
- **Apparel**: t-shirt, hoodie, sweatshirt, tote bag, cap, socks, leggings
- **Devices**: "screen" (NEVER "iPhone", "laptop", "device")
- **Wall Art/Frames**: "canvas" (NEVER include "frame")
- **Vehicles/Wraps**: "painted body panels" (NEVER "van", "car", "truck")
- **Mugs**: "mug body"
- **Packaging**: "box surface", "bottle label", "pouch surface", etc.
- **Print**: "business card", "flyer", "book cover", "magazine cover"
- **Billboards/Signs**: "billboard surface", "sign surface", "ad panel"

**Multiple Products:** Use comma-separated list: "t-shirt, mug body"

## OUTPUT FORMAT:
Return ONLY valid JSON (no markdown, no code blocks):
{{"enhanced_prompt": "...", "masking_products": "..."}}
"""
        
        # Decode base64 to bytes for Gemini
        image_bytes = base64.b64decode(image_base64)
        
        # Create the image part for Gemini
        image_part = types.Part.from_bytes(data=image_bytes, mime_type="image/png")
        
        response = client.models.generate_content(
            model="gemini-3-flash-preview",
            contents=[
                image_part,
                f"{system_instruction}\n\nAnalyze this product mockup image and generate a prompt to recreate it with a blank white product."
            ],
        )
        
        result_text = response.text.strip()
        print(f"[Gemini Vision] Raw response: {result_text}")
        
        # Extract JSON from response
        import re
        # Remove markdown code blocks if present
        if result_text.startswith('```'):
            result_text = re.sub(r'^```(?:json)?\s*', '', result_text)
            result_text = re.sub(r'\s*```$', '', result_text)
        
        json_match = re.search(r'\{.*\}', result_text, re.DOTALL)
        if json_match:
            data = json.loads(json_match.group(0))
            enhanced_prompt = data.get('enhanced_prompt', '')
            masking_products = data.get('masking_products')
            
            print(f"[Gemini Vision] Enhanced prompt: {enhanced_prompt}")
            print(f"[Gemini Vision] Masking products: {masking_products}")
            
            return {
                'enhanced_prompt': enhanced_prompt,
                'masking_products': masking_products
            }
        else:
            print(f"[Gemini Vision] No JSON found in response, using as plain text")
            return {
                'enhanced_prompt': result_text,
                'masking_products': None
            }
        
    except Exception as e:
        print(f"Gemini Vision error: {e}")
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


def process_generation_task(task_id, prompt, turnstile_token, remote_ip, skip_enhancement=False):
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

        # 2. Gemini - Prompt Enhancement, Validation & Masking Products (unified)
        # Skip if already processed (reference image case)
        if skip_enhancement and task.refactored_prompt:
            refactored_prompt = task.refactored_prompt
            masking_products = task.masking_products
            print(f'[Skip Enhancement] Using pre-computed prompt and masking_products')
        else:
            try:
                result = enhance_and_validate_prompt_with_gemini(prompt)
                
                refactored_prompt = result.get('enhanced_prompt', prompt)
                masking_products = result.get('masking_products')
                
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
                print(f"Gemini Enhancement Error: {e}")
                task.status = 'FAILED'
                task.error_message = f'AI Processing failed: {str(e)}'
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
                    "numberResults": 1,
                    "outputFormat": "JPEG",
                    "width": 1024,
                    "height": 1024,
                    "includeCost": True,
                    "outputType": [
                    "URL"
                    ],
                    "model": "openai:4@1",
                    "positivePrompt": refactored_prompt,
                    "taskUUID": str(uuid.uuid4())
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
        
        # Pre-computed results (will be set for reference images)
        pre_enhanced_prompt = None
        pre_masking_products = None

        if not turnstile_token:
            return Response({'error': 'Turnstile token is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Must have either prompt or reference image
        if not prompt and not reference_image and not reference_image_url:
            return Response({'error': 'Prompt or reference image is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # If reference image provided, analyze it with Gemini Vision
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
                
                # Analyze with Gemini Vision - gets prompt AND masking_products in one call
                result = analyze_reference_image_with_gemini(image_base64)
                prompt = result.get('enhanced_prompt', '')
                pre_enhanced_prompt = prompt  # Already enhanced by Gemini Vision
                pre_masking_products = result.get('masking_products')
                print(f'[Reference Image] Analyzed - Prompt: {prompt[:100]}..., Masking: {pre_masking_products}')
                
            except Exception as e:
                return Response({'error': f'Failed to process reference image: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

        # Create Task with pre-computed data if available
        task = GenerationTask.objects.create(
            prompt=prompt,
            refactored_prompt=pre_enhanced_prompt,
            masking_products=pre_masking_products
        )
        
        # Start Background Thread
        remote_ip = request.META.get('REMOTE_ADDR')
        # Pass flag indicating if enhancement is already done
        skip_enhancement = pre_enhanced_prompt is not None
        thread = threading.Thread(
            target=process_generation_task, 
            args=(task.id, prompt, turnstile_token, remote_ip, skip_enhancement)
        )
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


def generate_tags_with_gemini(mockup_id, *, update_seo=True):
    """
    Standalone function to generate tags, SEO title, description, and slug
    for a mockup using Gemini Vision. Can be called from API views or
    management commands.
    
    Returns dict with 'tags', 'seo_title', 'seo_description', 'slug'.
    Raises Exception on failure.
    """
    from google import genai
    from google.genai import types

    mockup = Mockup.objects.get(id=mockup_id)
    if not mockup.base_image_path:
        raise Exception('Mockup has no base image.')

    # Read image from R2
    s3 = boto3.client(
        's3',
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        config=boto3.session.Config(signature_version='s3v4'),
        region_name='auto'
    )

    response = s3.get_object(Bucket=settings.R2_BUCKET_NAME, Key=mockup.base_image_path)
    image_data = response['Body'].read()

    from .tagging import MOCKUP_PRODUCT_TAGS, normalized_tags

    user_prompt = """Analyze this product mockup image to generate SEO metadata for a "Mockup Generator" website.

IMPORTANT: This image may contain MULTIPLE products (e.g., a person wearing a t-shirt while holding a mug). 
Carefully identify ALL distinct products that could have designs printed on them and include tags for EACH product.

Return a JSON object with the following fields:
1. "tags": Up to 25 specific keywords useful for matching digital artwork to this mockup. Put the printable product types first, followed by surface, orientation, color, material and relevant supported uses. Describe only visible products; exclude decorative props and generic ecommerce keywords.
2. "seo_title": A catchy, SEO-friendly title mentioning ALL main products. Max 60 chars. Example: "T-Shirt and Mug Mockup Bundle - Lifestyle Scene"
3. "seo_description": A description for search results covering all products shown. Max 160 chars.

Ensure the output is valid JSON. Do not include markdown formatting like ```json.
"""

    user_prompt += "\nReturn an additional products array using ONLY these canonical product tags: " + json.dumps(MOCKUP_PRODUCT_TAGS)
    user_prompt += "\nList the main printable product first. Include only printable products visible in the image, not decorative props. Tags must prioritize product type, printable surface, orientation (portrait/landscape/square), and supported uses (wall art, clipart, digital paper, sublimation). Do not add unrelated products or generic ecommerce terms like dropshipping. Products array is for matching digital artwork to suitable mockups."

    # Use Gemini Vision
    client = genai.Client(api_key=settings.GOOGLE_GEMINI_API_KEY)
    image_part = types.Part.from_bytes(data=image_data, mime_type="image/png")

    gemini_response = client.models.generate_content(
        model="gemini-3-flash-preview",
        config=types.GenerateContentConfig(response_mime_type="application/json", response_json_schema={
            "type": "object", "required": ["products", "tags", "seo_title", "seo_description"],
            "properties": {
                "products": {"type": "array", "items": {"type": "string", "enum": MOCKUP_PRODUCT_TAGS}},
                "tags": {"type": "array", "maxItems": 25, "items": {"type": "string"}},
                "seo_title": {"type": "string", "maxLength": 60},
                "seo_description": {"type": "string", "maxLength": 160},
            },
        }),
        contents=[
            image_part,
            user_prompt
        ],
    )

    result_text = gemini_response.text.strip()
    print(f"[Gemini Tags] Raw response: {result_text}")

    # Remove markdown code blocks if present
    if result_text.startswith('```'):
        result_text = re.sub(r'^```(?:json)?\s*', '', result_text)
        result_text = re.sub(r'\s*```$', '', result_text)

    json_match = re.search(r'\{.*\}', result_text, re.DOTALL)
    if not json_match:
        raise Exception(f"No JSON found in Gemini response: {result_text[:200]}")

    data = json.loads(json_match.group(0))

    products = [tag for tag in normalized_tags(data.get('products', [])) if tag in MOCKUP_PRODUCT_TAGS]
    tags = normalized_tags(products + normalized_tags(data.get('tags', [])))
    seo_title = data.get('seo_title', '')
    seo_description = data.get('seo_description', '')

    # Save to Mockup
    mockup.tags = tags
    if update_seo:
        mockup.seo_title = seo_title
        mockup.seo_description = seo_description
        mockup.save(update_fields=['tags', 'seo_title', 'seo_description', 'slug'])
    else:
        mockup.save(update_fields=['tags'])

    return {
        'tags': tags,
        'seo_title': seo_title,
        'seo_description': seo_description,
        'slug': mockup.slug
    }


class GenerateTagsAPIView(APIView):
    """
    Analyzes the mockup image using Gemini Vision to generate:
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
            Mockup.objects.get(id=mockup_id)
        except Mockup.DoesNotExist:
            return Response({'error': 'Mockup not found.'}, status=status.HTTP_404_NOT_FOUND)

        try:
            result = generate_tags_with_gemini(mockup_id)
            return Response(result)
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
        mockup.save(update_fields=['auto_mask_status'])

        if not mockup.base_image_path:
             print(f"Błąd: Mockup {mockup_id} nie ma obrazu bazowego")
             mockup.auto_mask_status = 'failed'
             mockup.save(update_fields=['auto_mask_status'])
             return

        # 1. Download Base Image
        import tempfile
        import os
        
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
                            "positivePrompt": f"Change color of white areas of {product} to flat 2D, pure #00FF00 green, on pure #000000 black background.",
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
                mockup.save(update_fields=['auto_mask_status'])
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
                mockup.save(update_fields=['auto_mask_status'])
                
            except Exception as e:
                print(f"Auto Mask Inner Error: {e}")
                mockup.auto_mask_status = 'failed'
                mockup.save(update_fields=['auto_mask_status'])

    except Exception as e:
        print(f"Process Auto Mask Task Error: {e}")
        try:
             mockup = Mockup.objects.get(id=mockup_id)
             mockup.auto_mask_status = 'failed'
             mockup.save(update_fields=['auto_mask_status'])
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
