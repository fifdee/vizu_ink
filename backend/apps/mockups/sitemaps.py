from types import SimpleNamespace
from urllib.parse import urlparse

from django.conf import settings
from django.contrib.sitemaps import Sitemap
from django.urls import reverse
from .models import Mockup


class PublicDomainSitemap(Sitemap):
    def get_urls(self, page=1, site=None, protocol=None):
        public = urlparse(settings.FRONTEND_URL)
        return super().get_urls(page=page, site=SimpleNamespace(domain=public.netloc), protocol=public.scheme)


class PublicPagesSitemap(PublicDomainSitemap):
    changefreq = 'weekly'
    priority = 0.9

    def items(self):
        return ['/', '/templates/', '/guides/etsy-digital-downloads/']

    def location(self, item):
        return item


class MockupSitemap(PublicDomainSitemap):
    changefreq = 'weekly'
    priority = 0.7

    def items(self):
        return Mockup.objects.filter(is_public=True, status='approved')

    def lastmod(self, obj):
        return obj.updated_at

    def location(self, obj):
        return reverse('template_detail', kwargs={'slug': obj.slug or str(obj.id)})
