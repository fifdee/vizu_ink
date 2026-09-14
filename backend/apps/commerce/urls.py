from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views, drive_views

router = DefaultRouter()
router.register('listings', views.ListingViewSet, basename='commerce-listing')

urlpatterns = [
    path('drive/', drive_views.connection),
    path('drive/connect/', drive_views.connect),
    path('drive/begin/', drive_views.begin, name='drive-begin'),
    path('drive/callback/', drive_views.callback, name='drive-callback'),
    path('etsy/', views.connection),
    path('etsy/connect/', views.connect),
    path('etsy/begin/', views.begin, name='etsy-begin'),
    path('etsy/callback/', views.callback, name='etsy-callback'),
    path('etsy/taxonomy/', views.taxonomy),
    path('etsy/taxonomy/<int:taxonomy_id>/properties/', views.properties),
    path('', include(router.urls)),
]
