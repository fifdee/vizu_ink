"""
Views for the common app.
"""
from rest_framework import status, permissions, generics
from rest_framework.views import APIView
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend
from django.utils import timezone
from django.core.mail import send_mail
from django.conf import settings

from .models import SupportMessage
from .serializers import (
    SupportMessageCreateSerializer,
    SupportMessageSerializer,
    SupportMessageRespondSerializer
)


class IsAdminUser(permissions.BasePermission):
    """Permission class that only allows admin users."""
    
    def has_permission(self, request, view):
        return request.user and request.user.is_staff


class SubmitFeedbackView(APIView):
    """API endpoint for users to submit feedback/support messages."""
    
    permission_classes = [permissions.AllowAny]
    
    def post(self, request):
        serializer = SupportMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        # Link to user if authenticated
        user = request.user if request.user.is_authenticated else None
        serializer.save(user=user)
        
        return Response(
            {'message': 'Thank you for your feedback! We will get back to you soon.'},
            status=status.HTTP_201_CREATED
        )


class AdminFeedbackListView(generics.ListAPIView):
    """API endpoint for admins to view all support messages."""
    
    permission_classes = [IsAdminUser]
    serializer_class = SupportMessageSerializer
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ['status', 'category']
    
    def get_queryset(self):
        return SupportMessage.objects.all().order_by('-created_at')


class AdminFeedbackRespondView(APIView):
    """API endpoint for admins to respond to a support message."""
    
    permission_classes = [IsAdminUser]
    
    def post(self, request, pk):
        try:
            message = SupportMessage.objects.get(pk=pk)
        except SupportMessage.DoesNotExist:
            return Response(
                {'error': 'Message not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        serializer = SupportMessageRespondSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        response_text = serializer.validated_data['response']
        
        # Update the message
        message.admin_response = response_text
        message.status = 'answered'
        message.responded_at = timezone.now()
        message.save()
        
        # Send email to user
        try:
            send_mail(
                subject=f"Re: {message.subject}",
                message=response_text,
                from_email='vizu@vizu.ink',
                recipient_list=[message.email],
                fail_silently=False,
            )
        except Exception as e:
            # Log the error but don't fail the request
            print(f"Failed to send email: {e}")
            return Response(
                {
                    'message': 'Response saved but email failed to send.',
                    'email_error': str(e)
                },
                status=status.HTTP_200_OK
            )
        
        return Response(
            {'message': 'Response sent successfully.'},
            status=status.HTTP_200_OK
        )


class AdminFeedbackDeleteView(APIView):
    """API endpoint for admins to delete a support message."""
    
    permission_classes = [IsAdminUser]
    
    def delete(self, request, pk):
        try:
            message = SupportMessage.objects.get(pk=pk)
        except SupportMessage.DoesNotExist:
            return Response(
                {'error': 'Message not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        message.delete()
        
        return Response(
            {'message': 'Message deleted successfully.'},
            status=status.HTTP_200_OK
        )
