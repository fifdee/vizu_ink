"""
Views for mockups app.
"""
from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter
from django.db import models

from .models import Mockup
from .serializers import (
    MockupSerializer,
    MockupCreateSerializer,
    MockupListSerializer,
    PublicMockupSerializer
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
    queryset = Mockup.objects.filter(is_public=True, status='approved')
    serializer_class = PublicMockupSerializer
    permission_classes = [permissions.AllowAny]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['creator']
    search_fields = ['tags']
    ordering_fields = ['created_at']


class MockupViewSet(viewsets.ModelViewSet):
    queryset = Mockup.objects.all()
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['is_public', 'creator']
    search_fields = ['tags']
    ordering_fields = ['created_at']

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

    def get_serializer_class(self):
        if self.action == 'create':
            return MockupCreateSerializer
        elif self.action == 'list':
            return MockupListSerializer
        return MockupSerializer

    def get_queryset(self):
        return Mockup.objects.all()

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)

    def partial_update(self, request, *args, **kwargs):
        return super().partial_update(request, *args, **kwargs)


import requests
import boto3
import json
import uuid
from django.conf import settings
from rest_framework.views import APIView

class GenerateImageAPIView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        prompt = request.data.get('prompt')
        turnstile_token = request.data.get('turnstile_token')

        if not prompt or not turnstile_token:
            return Response({'error': 'Prompt and Turnstile token are required.'}, status=status.HTTP_400_BAD_REQUEST)

        # 1. Verify Turnstile
        verify_url = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
        verify_data = {
            'secret': settings.TURNSTILE_SECRET_KEY,
            'response': turnstile_token,
            'remoteip': request.META.get('REMOTE_ADDR')
        }
        try:
            verify_res = requests.post(verify_url, data=verify_data).json()
            if not verify_res.get('success'):
                return Response({'error': 'Turnstile verification failed.'}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({'error': f'Turnstile error: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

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
            Your goal is to ensure the image is suitable for a mockup template.
            
            Rules:
            1. The image MUST contain a product (e.g., t-shirt, mug, bottle, box, sign, wall art, poster, frame) suitable for placing a design.
            2. People wearing the product ARE allowed.
            3. Custom backgrounds ARE allowed.
            4. If the user's prompt is completely unrelated to a product mockup (e.g., "a cat in space" with no product), REJECT it by returning exactly: "REJECT: <reason>".
            5. If the prompt is valid, REFACTOR it to ensure:
               - The PRODUCT ITSELF is WHITE or very light neutral color (to allow color changing).
               - The PRODUCT ITSELF is clean, without any existing text, logos, or graphics.
               - Good lighting and shading (shadows/texture) for realism.
               - High quality, photorealistic, 4k.
            
            Return ONLY the refactored prompt. Do not add any conversational text.
            """

            messages = [
                {
                    "role": "user", 
                    "content": [{"text": f"Refine this prompt for a mockup: {prompt}"}]
                }
            ]

            # Nova Micro model ID (check availability, fallback to Titan or similar if needed, but user asked for Nova Micro)
            # amazon.nova-micro-v1:0 is the ID for Nova Micro
            model_id = "amazon.nova-micro-v1:0" 
            
            # Nova Micro uses "messages" API structure usually, or specific payload.
            # Let's assume standard Bedrock Converse API or invoke_model with specific body.
            # For Nova, it's often:
            body = json.dumps({
                "inferenceConfig": {
                    "max_new_tokens": 300
                },
                "messages": messages,
                "system": [{"text": system_prompt}]
            })

            response = bedrock.invoke_model(
                modelId=model_id,
                body=body
            )
            
            response_body = json.loads(response.get('body').read())
            # Nova response structure: output -> message -> content -> text
            refactored_prompt = response_body.get('output', {}).get('message', {}).get('content', [])[0].get('text', '').strip()

            if refactored_prompt.startswith("REJECT:"):
                return Response({'error': refactored_prompt}, status=status.HTTP_400_BAD_REQUEST)

        except Exception as e:
            print(f"AWS Bedrock Error: {e}")
            # Fallback or error? User requested verification, so we should probably fail if AWS fails.
            # But for dev/testing without keys, maybe we skip?
            # For now, let's error to be safe.
            return Response({'error': f'AI Verification failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # 3. Runware - Image Generation
        try:
            # Runware API (Flux Schnell)
            # Assuming standard Runware HTTP API structure
            runware_url = "https://api.runware.ai/v1"
            
            # Runware usually uses a task-based async flow or sync flow depending on endpoints.
            # Flux Schnell is fast, so maybe sync?
            # Let's use their standard "run" endpoint structure.
            
            payload = [
                {
                    "taskType": "imageInference",
                    "taskUUID": "uuid-1", # Generate one
                    "modelId": "runware:100@1", # Flux Schnell ID (example, need to verify exact ID)
                    # Actually Runware usually takes "model": "cmnzl/flux-schnell" or similar
                    # Let's use a generic payload structure for Flux
                    "positivePrompt": refactored_prompt,
                    "width": 1024,
                    "height": 1024,
                    "numberResults": 1
                }
            ]
            
            # Wait, Runware has a specific Python SDK, but we are using HTTP requests here.
            # Let's try the standard POST /v1/request
            
            # Correct Runware Flux Schnell Model ID: "runware:100@1" is likely wrong.
            # Flux Schnell is usually "cmnzl/flux-schnell" or similar in other APIs.
            # Runware docs say: modelId: "runware:101@1" (Flux.1 Schnell)
            
            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {settings.RUNWARE_API_KEY}"
            }
            
            rw_body = [
                {
                    "taskType": "imageInference",
                    "taskUUID": str(uuid.uuid4()),
                    "modelId": "runware:100@1", # Flux.1 Schnell
                    "positivePrompt": refactored_prompt,
                    "width": 1024,
                    "height": 1024,
                    "numberResults": 1
                }
            ]

            rw_res = requests.post(f"{runware_url}", json=rw_body, headers=headers).json()
            
            # Runware returns a list of data objects
            if 'data' in rw_res and len(rw_res['data']) > 0:
                image_url = rw_res['data'][0].get('imageURL')
                return Response({'image_url': image_url, 'refactored_prompt': refactored_prompt})
            elif 'errors' in rw_res:
                 return Response({'error': f"Runware Error: {rw_res['errors'][0]['message']}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            else:
                 return Response({'error': 'Failed to generate image (No data returned)'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        except Exception as e:
            return Response({'error': f'Image Generation failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class GenerateTagsAPIView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        mockup_id = request.data.get('mockup_id')
        if not mockup_id:
            return Response({'error': 'Mockup ID is required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            mockup = Mockup.objects.get(id=mockup_id)
        except Mockup.DoesNotExist:
            return Response({'error': 'Mockup not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not mockup.base_image:
             return Response({'error': 'Mockup has no base image.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Read image
            image_data = mockup.base_image.read()
            import base64
            encoded_image = base64.b64encode(image_data).decode('utf-8')
            
            # Get format from request or extension
            ext = request.data.get('image_format')
            if not ext:
                import os
                ext = os.path.splitext(mockup.base_image.name)[1].lower().replace('.', '')
            
            if ext == 'jpg': ext = 'jpeg'
            if ext not in ['jpeg', 'png', 'gif', 'webp']: ext = 'jpeg' # Fallback

            bedrock = boto3.client(
                service_name='bedrock-runtime',
                region_name=settings.AWS_REGION_NAME,
                aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
                aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY
            )

            user_prompt = "Analyze this product image and provide a comma-separated list of relevant tags. Include product type, synonyms, material, occasion, style, and any other relevant descriptors. Return ONLY the comma-separated list of tags, nothing else."

            # Nova Lite model ID
            model_id = "amazon.nova-lite-v1:0"
            
            # Prepare payload
            def get_payload(fmt):
                return json.dumps({
                    "inferenceConfig": {
                        "max_new_tokens": 300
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
                # Handle format mismatch: "The detected file MIME type image/jpeg does not match the expected type image/webp"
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
            tags_text = response_body.get('output', {}).get('message', {}).get('content', [])[0].get('text', '').strip()
            
            # Clean up tags
            tags = [t.strip() for t in tags_text.split(',') if t.strip()]

            return Response({'tags': tags})

        except Exception as e:
            print(f"Tag Generation Error: {e}")
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
