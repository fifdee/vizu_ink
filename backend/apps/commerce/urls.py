from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register('listings', views.ListingViewSet, basename='commerce-listing')

urlpatterns = [
    path('etsy/', views.connection),
    path('etsy/connect/', views.connect),
    path('etsy/begin/', views.begin, name='etsy-begin'),
    path('etsy/callback/', views.callback, name='etsy-callback'),
    path('etsy/taxonomy/', views.taxonomy),
    path('etsy/taxonomy/<int:taxonomy_id>/properties/', views.properties),
    path('', include(router.urls)),
]
