"""
URL configuration for public mockups.
"""
from rest_framework.routers import DefaultRouter
from django.urls import path, include
from .views import (
    PublicMockupViewSet,
    MockupViewSet,
    GenerateImageAPIView,
    GenerateTagsAPIView,
    GetGenerationStatusAPIView,
    UploadUrlView,
    UpscaleMockupView,
    AutoMaskAPIView,
    PublicMockupDetailView,
    RecordStatisticAPIView,
    GetStatisticMedianAPIView,
)

router = DefaultRouter()
router.register(r'mockups', PublicMockupViewSet, basename='mockups')
router.register(r'my-mockups', MockupViewSet, basename='my-mockups')

urlpatterns = [
    path('', include(router.urls)),
    path('generate-image/', GenerateImageAPIView.as_view(), name='generate-image'),
    path('mockups/templates/<str:identifier>/', PublicMockupDetailView.as_view(), name='public-mockup-detail'),
    path('generated/status/<uuid:task_id>/', GetGenerationStatusAPIView.as_view(), name='generation_status'),
    path('generate-tags/', GenerateTagsAPIView.as_view(), name='generate-tags'),
    path('upload-url/', UploadUrlView.as_view(), name='upload-url'),
    path('mockups/<int:pk>/upscale/', UpscaleMockupView.as_view(), name='upscale-mockup'),
    path('auto-mask/', AutoMaskAPIView.as_view(), name='auto-mask'),
    path('statistics/', RecordStatisticAPIView.as_view(), name='record-statistic'),
    path('statistics/median/<str:task_type>/', GetStatisticMedianAPIView.as_view(), name='statistic-median'),
]
