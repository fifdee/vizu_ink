"""
Views for generated app.
"""
from rest_framework import viewsets, permissions
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.filters import SearchFilter, OrderingFilter

from .models import GeneratedMockup
from .serializers import GeneratedMockupSerializer


class GeneratedMockupViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = GeneratedMockupSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_fields = ['mockup']
    search_fields = ['mockup__name']
    ordering_fields = ['created_at']

    def get_queryset(self):
        return GeneratedMockup.objects.filter(user=self.request.user)
