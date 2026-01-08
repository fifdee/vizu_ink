"""
URL configuration for mockup_generator project.
"""
from django.contrib import admin
from django.urls import path, include
from django.views.generic import RedirectView
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    # trigger reload
    path('admin/', admin.site.urls),
    path('api/auth/', include('dj_rest_auth.urls')),
    path('api/auth/registration/', include('dj_rest_auth.registration.urls')),
    path('accounts/', include('allauth.urls')),
    path('api/', include('apps.mockups.urls')),
    path('api/', include('apps.common.urls')),
    path('api/admin/', include('apps.mockups.admin_urls')),
    path('api/generated/', include('apps.generated.urls')),
    # Redirect to Frontend
    path('password-reset/confirm/<uidb64>/<token>/', RedirectView.as_view(url='http://localhost:5173/#password-reset/%(uidb64)s/%(token)s'), name='password_reset_confirm'),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
