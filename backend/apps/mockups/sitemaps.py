from django.contrib.sitemaps import Sitemap
from django.urls import reverse
from .models import Mockup

class MockupSitemap(Sitemap):
    changefreq = "weekly"
    priority = 0.8
    protocol = "https"

    def items(self):
        return Mockup.objects.filter(is_public=True, status='approved')

    def lastmod(self, obj):
        return obj.updated_at
        
    def location(self, obj):
        # Point to the Django SSR landing page
        # This returns /templates/<slug>/
        return reverse('template_detail', kwargs={'slug': obj.slug}) if obj.slug else reverse('template_detail', kwargs={'slug': str(obj.id)})
