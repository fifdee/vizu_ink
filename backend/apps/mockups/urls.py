"""
URL configuration for public mockups.
"""
from rest_framework.routers import DefaultRouter
from django.urls import path, include
from .views import PublicMockupViewSet, MockupViewSet

router = DefaultRouter()
router.register(r'mockups', PublicMockupViewSet, basename='mockups')
router.register(r'my-mockups', MockupViewSet, basename='my-mockups')

urlpatterns = [
    path('', include(router.urls)),
]
