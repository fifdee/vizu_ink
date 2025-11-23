"""
URL configuration for admin mockups.
"""
from rest_framework.routers import DefaultRouter
from django.urls import path, include
from .views import AdminMockupViewSet

router = DefaultRouter()
router.register(r'mockups', AdminMockupViewSet, basename='admin-mockups')

urlpatterns = [
    path('', include(router.urls)),
]
