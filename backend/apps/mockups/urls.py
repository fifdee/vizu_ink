"""
URL configuration for public mockups.
"""
from rest_framework.routers import DefaultRouter
from django.urls import path, include
from .views import PublicMockupViewSet

router = DefaultRouter()
router.register(r'mockups', PublicMockupViewSet, basename='mockups')

urlpatterns = [
    path('', include(router.urls)),
]
