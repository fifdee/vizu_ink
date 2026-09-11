"""
URL configuration for mockup_generator project.
"""
from django.contrib import admin
from django.urls import path, include
from django.views.generic import RedirectView
from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from django.contrib.sitemaps.views import sitemap
from apps.mockups.sitemaps import MockupSitemap, PublicPagesSitemap
from apps.mockups.views_seo import robots_txt, template_detail_view, template_directory_view


@never_cache
@require_GET
def csrf_token(request):
    return JsonResponse({'csrfToken': get_token(request)})


def health_check(request):
    """Health check endpoint for Railway monitoring"""
    return JsonResponse({
        'status': 'healthy',
        'service': 'vizu-backend',
    })


sitemaps = {
    'pages': PublicPagesSitemap,
    'mockups': MockupSitemap,
}

urlpatterns = [
    # Health check for Railway
    path('api/health/', health_check, name='health_check'),
    
    # SEO
    path('sitemap.xml', sitemap, {'sitemaps': sitemaps}, name='django.contrib.sitemaps.views.sitemap'),
    path('robots.txt', robots_txt, name='robots_txt'),
    path('templates/', template_directory_view, name='template_directory'),
    path('templates/<slug:slug>/', template_detail_view, name='template_detail'),

    # trigger reload
    path('admin/', admin.site.urls),
    path('api/auth/csrf/', csrf_token, name='csrf_token'),
    path('api/auth/', include('dj_rest_auth.urls')),
    path('api/auth/registration/', include('dj_rest_auth.registration.urls')),
    path('accounts/', include('allauth.urls')),
    path('api/', include('apps.mockups.urls')),
    path('api/', include('apps.common.urls')),
    path('api/admin/', include('apps.mockups.admin_urls')),
    path('api/commerce/', include('apps.commerce.urls')),
    path('api/generated/', include('apps.generated.urls')),
    path('api/subscriptions/', include('apps.subscriptions.urls')),
    # Redirect to Frontend (uses FRONTEND_URL from settings)
    path('password-reset/confirm/<uidb64>/<token>/', 
         RedirectView.as_view(url=f'{settings.FRONTEND_URL}/#password-reset/%(uidb64)s/%(token)s'), 
         name='password_reset_confirm'),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
