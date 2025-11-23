"""
URL configuration for generated app.
"""
from rest_framework.routers import DefaultRouter
from django.urls import path, include
from .views import GeneratedMockupViewSet

router = DefaultRouter()
router.register(r'', GeneratedMockupViewSet, basename='generated-mockups')

urlpatterns = [
    path('', include(router.urls)),
]
