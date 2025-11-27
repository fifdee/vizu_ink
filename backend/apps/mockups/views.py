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
    search_fields = ['name', 'description']
    ordering_fields = ['created_at', 'name']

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
    search_fields = ['name', 'description']
    ordering_fields = ['created_at', 'name']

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
