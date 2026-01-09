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
        # Point to the frontend hash URL for now
        # Ideally this should be a real URL, but since it's a SPA we assume the hash logic
        # OR if we move to History API, it would be /templates/{slug}
        # For now, let's stick to valid URL structure that Google *can* parse if configured
        return f"/#templates/{obj.slug}" if obj.slug else f"/#templates/{obj.id}"
