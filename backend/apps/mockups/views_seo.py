from django.shortcuts import get_object_or_404, render
from django.http import HttpResponse
from django.views.decorators.http import require_GET
from django.conf import settings
from .models import Mockup
from apps.common.utils.r2 import generate_presigned_get_url

@require_GET
def robots_txt(request):
    lines = [
        "User-agent: *",
        "Allow: /",
        f"Sitemap: https://vizu.ink/sitemap.xml",
    ]
    return HttpResponse("\n".join(lines), content_type="text/plain")

@require_GET
def social_share_template(request, identifier):
    """
    Serve an HTML page with Open Graph tags for social crawlers,
    then redirect users to the actual SPA.
    """
    # Try ID then Slug
    if identifier.isdigit():
        mockup = get_object_or_404(Mockup, id=int(identifier), is_public=True)
    else:
        mockup = get_object_or_404(Mockup, slug=identifier, is_public=True)

    # Prepare Data
    title = mockup.seo_title or f"Mockup #{mockup.id}"
    description = mockup.seo_description or "Create stunning product mockups with Vizu."
    
    # Image logic (prioritize upscaled, then medium, then base)
    image_path = mockup.upscaled_base_image_path or mockup.medium_base_image_path or mockup.base_image_path
    image_url = generate_presigned_get_url(image_path) if image_path else ""

    # Redirect URL (The Frontend URL)
    frontend_base = getattr(settings, 'FRONTEND_URL', '')
    # Remove trailing slash from base if present to avoid double slashes
    if frontend_base.endswith('/'):
        frontend_base = frontend_base[:-1]
        
    redirect_url = f"{frontend_base}/#generator?template={mockup.id}"

    html = f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>{title} | Vizu</title>
    
    <meta property="og:title" content="{title}" />
    <meta property="og:description" content="{description}" />
    <meta property="og:image" content="{image_url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Vizu Mockups" />
    
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{title}" />
    <meta name="twitter:description" content="{description}" />
    <meta name="twitter:image" content="{image_url}" />
    
    <script>
        window.location.href = "{redirect_url}";
    </script>
</head>
<body>
    <p>Redirecting to <a href="{redirect_url}">{title}</a>...</p>
</body>
</html>"""
    
    return HttpResponse(html)

@require_GET
def social_share_home(request):
    """
    Serve HTML for homepage social sharing.
    """
    title = "Vizu Mockups - Create High Quality Product Mockups"
    description = "Free online mockup generator. Create professional product mockups for your print on demand business in seconds. Thousands of high-quality templates."
    
    # Use a generic social image if available, or just leave it for platform to pick from og:image
    image_url = "https://assets.vizu.ink/static/social-preview.jpg" 

    frontend_base = getattr(settings, 'FRONTEND_URL', '')
    if frontend_base.endswith('/'):
        frontend_base = frontend_base[:-1]

    redirect_url = f"{frontend_base}/"
    
    html = f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>{title}</title>
    
    <meta property="og:title" content="{title}" />
    <meta property="og:description" content="{description}" />
    <meta property="og:image" content="{image_url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Vizu Mockups" />
    
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{title}" />
    <meta name="twitter:description" content="{description}" />
    <meta name="twitter:image" content="{image_url}" />
    
    <script>
        window.location.href = "{redirect_url}";
    </script>
</head>
<body>
    <p>Redirecting to <a href="{redirect_url}">Vizu Mockups</a>...</p>
</body>
</html>"""

    return HttpResponse(html)
