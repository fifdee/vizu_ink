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
    IsOwnerOrAdmin
)


class PublicMockupViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Mockup.objects.filter(is_public=True)
    serializer_class = PublicMockupSerializer
    permission_classes = [permissions.AllowAny]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['creator']
    search_fields = ['name', 'tags']
    ordering_fields = ['created_at', 'name']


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
        user = self.request.user
        if hasattr(user, 'profile') and user.profile.role == 'admin':
            return Mockup.objects.all()
        return Mockup.objects.filter(
            models.Q(is_public=True) | models.Q(creator=user)
        )

    def perform_create(self, serializer):
        serializer.save(creator=self.request.user)


class AdminMockupViewSet(viewsets.ModelViewSet):
    queryset = Mockup.objects.all()
    permission_classes = [IsAdminOrReadOnly]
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
