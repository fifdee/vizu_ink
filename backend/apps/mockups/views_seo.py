from django.shortcuts import get_object_or_404
from django.http import HttpResponse
from django.views.decorators.http import require_GET
from django.conf import settings
from .models import Mockup
from apps.common.utils.r2 import generate_presigned_get_url
from django.core.paginator import Paginator

def get_common_styles():
    return """
    <style>
        body { font-family: 'Inter', system-ui, -apple-system, sans-serif; line-height: 1.6; color: #1a1a1a; max-width: 1200px; margin: 0 auto; padding: 20px; }
        header { border-bottom: 1px solid #eee; padding-bottom: 20px; margin-bottom: 40px; display: flex; justify-content: space-between; align-items: center; }
        h1 { font-size: 2.5rem; margin-bottom: 1rem; color: #111; }
        .btn { display: inline-block; background: #000; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 500; }
        .btn:hover { background: #333; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 30px; }
        .card { border: 1px solid #eee; border-radius: 8px; overflow: hidden; transition: transform 0.2s; }
        .card:hover { transform: translateY(-4px); box-shadow: 0 4px 12px rgba(0,0,0,0.05); }
        .card img { width: 100%; height: 250px; object-fit: cover; background: #f5f5f5; }
        .card-body { padding: 16px; }
        .card-title { font-weight: 600; margin-bottom: 8px; display: block; text-decoration: none; color: inherit; }
        .hero { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: start; }
        .hero-img { width: 100%; border-radius: 12px; background: #f5f5f5; }
        .stats { color: #666; font-size: 0.9rem; margin-top: 8px; }
        .breadcrumb { margin-bottom: 20px; color: #666; }
        .breadcrumb a { color: #000; text-decoration: none; }
        @media (max-width: 768px) { .hero { grid-template-columns: 1fr; } }
    </style>
    """

@require_GET
def robots_txt(request):
    lines = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /admin/",
        "Disallow: /accounts/",
        f"Sitemap: {settings.FRONTEND_URL.rstrip('/')}/sitemap.xml",
    ]
    return HttpResponse("\n".join(lines), content_type="text/plain")

@require_GET
def template_directory_view(request):
    """
    List all public templates to prevent orphan pages.
    """
    # Pagination: Show 24 items per page
    mockups_list = Mockup.objects.filter(is_public=True, status='approved').order_by('-created_at')
    paginator = Paginator(mockups_list, 24)
    
    page_number = request.GET.get('page')
    page_obj = paginator.get_page(page_number)
    
    frontend_base = getattr(settings, 'FRONTEND_URL', 'https://vizu.ink').rstrip('/')
    
    items_html = ""
    for mockup in page_obj:
        title = mockup.seo_title or f"Mockup #{mockup.id}"
        # Use simple image logic - prefer medium for directory functionality
        img_path = mockup.medium_base_image_path or mockup.base_image_path
        img_url = generate_presigned_get_url(img_path) if img_path else f"{frontend_base}/images/placeholder.webp"
        slug = mockup.slug or str(mockup.id)
        
        items_html += f"""
        <article class="card">
            <a href="/templates/{slug}/">
                <img src="{img_url}" alt="{title} Mockup" loading="lazy">
            </a>
            <div class="card-body">
                <a href="/templates/{slug}/" class="card-title">{title}</a>
            </div>
        </article>
        """

    # Pagination Controls
    pagination_html = '<div style="margin-top: 40px; text-align: center;">'
    if page_obj.has_previous():
        pagination_html += f'<a href="?page={page_obj.previous_page_number()}" class="btn" style="margin-right: 10px;">&larr; Previous</a>'
    
    pagination_html += f'<span style="margin: 0 15px; color: #666;">Page {page_obj.number} of {page_obj.paginator.num_pages}</span>'
    
    if page_obj.has_next():
        pagination_html += f'<a href="?page={page_obj.next_page_number()}" class="btn" style="margin-left: 10px;">Next &rarr;</a>'
    pagination_html += '</div>'

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Mockup Templates for Etsy Sellers | Vizu.ink</title>
    <link rel="canonical" href="{frontend_base}/templates/{'?page=' + str(page_obj.number) if page_obj.number > 1 else ''}">
    <meta name="description" content="Explore product mockup templates for Etsy listing photos, digital artwork and print-on-demand designs. Page {page_obj.number}.">
    {get_common_styles()}
</head>
<body>
    <header>
        <a href="{frontend_base}" style="font-weight:bold; font-size:1.5rem; text-decoration:none; color:#000;">Vizu.ink</a>
        <a href="{frontend_base}/#generator" class="btn">Go to Generator</a>
    </header>
    
    <main>
        <h1>Mockup templates for your next Etsy listing</h1>
        <p style="margin-bottom: 30px; max-width: 600px; color: #666;">
            Browse our extensive collection of professional mockups. 
            Try a template in the mockup generator, or create an account to prepare a digital Etsy listing with your files and AI-assisted copy.
        </p>
        
        <div class="grid">
            {items_html}
        </div>
        
        {pagination_html}
    </main>
    
    <footer style="margin-top: 60px; padding-top: 20px; border-top: 1px solid #eee; text-align: center; color: #666;">
        <p>&copy; {2026} Vizu.ink. All rights reserved.</p>
    </footer>
</body>
</html>"""

    return HttpResponse(html)

@require_GET
def template_detail_view(request, slug):
    """
    SSR Landing page for a specific template.
    """
    # Try slug first, then fallback to ID if it looks like an ID (though slug param enforces string)
    mockup = None
    if slug.isdigit():
        mockup = Mockup.objects.filter(id=int(slug), is_public=True).first()
    
    if not mockup:
        mockup = get_object_or_404(Mockup, slug=slug, is_public=True)

    # SEO Metadata
    title = mockup.seo_title or f"Mockup #{mockup.id}"
    description = mockup.seo_description or "Create stunning product mockups with Vizu.ink. High resolution, easy to use, instantly downloadable."
    
    # Image logic - OPTIMIZED: Use medium image for web display to improve load speed
    # Only use base/upscaled if medium doesn't exist
    display_image_path = mockup.medium_base_image_path or mockup.base_image_path
    
    # Generate URL
    image_url = generate_presigned_get_url(display_image_path) if display_image_path else ""
    
    # Ensure full absolute URL for OG tags if not already
    # Presigned URLs are absolute (R2/S3), so we are good.
    
    # Links
    frontend_base = getattr(settings, 'FRONTEND_URL', 'https://vizu.ink').rstrip('/')
    customize_url = f"{frontend_base}/#generator?template={mockup.id}"
    page_url = f"{frontend_base}/templates/{slug}/"
    
    # Breadcrumb
    breadcrumb_html = f"""
    <div class="breadcrumb">
        <a href="{frontend_base}">Home</a> &rsaquo; 
        <a href="/templates/">Templates</a> &rsaquo; 
        <span>{title}</span>
    </div>
    """

    # Structured Data (Product/ImageObject)
    structured_data = f"""
    <script type="application/ld+json">
    {{
      "@context": "https://schema.org/",
      "@type": "ImageObject",
      "contentUrl": "{image_url}",
      "license": "{frontend_base}/#legal",
      "acquireLicensePage": "{frontend_base}/#pricing",
      "creditText": "Vizu.ink Mockups",
      "creator": {{
        "@type": "Organization",
        "name": "Vizu"
      }},
      "copyrightNotice": "Vizu",
      "name": "{title}",
      "description": "{description}"
    }}
    </script>
    """

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{title} - Free Mockup Generator | Vizu</title>
    <meta name="description" content="{description}">
    <link rel="canonical" href="{page_url}" />
    
    <!-- Open Graph -->
    <meta property="og:title" content="{title}" />
    <meta property="og:description" content="{description}" />
    <meta property="og:image" content="{image_url}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Vizu Mockups" />
    <meta property="og:url" content="{page_url}" />
    
    <!-- Twitter -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{title}" />
    <meta name="twitter:description" content="{description}" />
    <meta name="twitter:image" content="{image_url}" />
    
    <!-- Pinterest -->
    <meta name="pinterest-rich-pin" content="true" />
    
    {get_common_styles()}
    {structured_data}
</head>
<body>
    <header>
        <a href="/templates/" style="font-weight:bold; font-size:1.5rem; text-decoration:none; color:#000;">Vizu.ink</a>
        <a href="{customize_url}" class="btn">Customize This Mockup</a>
    </header>
    
    <main>
        {breadcrumb_html}
        
        <div class="hero">
            <div class="hero-image">
                <!-- data-pin-media helps Pinterest pick the right image -->
                <img src="{image_url}" alt="{title}" class="hero-img" data-pin-media="{image_url}" data-pin-description="{description}">
            </div>
            <div class="hero-content">
                <h1>{title}</h1>
                <p style="font-size: 1.1rem; color: #444; margin-bottom: 2rem;">
                    {description}
                </p>
                
                <div style="background:#f9f9f9; padding:20px; border-radius:8px; margin-bottom:20px;">
                    <h3 style="margin-top:0;">Mockup Details</h3>
                    <ul style="padding-left:20px; color:#555;">
                        <li>High Resolution</li>
                        <li>Instant Browser Formatting</li>
                        <li>No Photoshop Required</li>
                        <li>Tags: {', '.join(mockup.tags) if mockup.tags else 'Product, Design, Mockup'}</li>
                    </ul>
                </div>
                
                <a href="{customize_url}" class="btn" style="width:100%; text-align:center; box-sizing:border-box;">
                    Start Customizing Now &rarr;
                </a>
                <p class="stats">
                    Create professional product shots in seconds with our AI-powered generator.
                </p>
            </div>
        </div>
        
        <div style="margin-top: 80px;">
            <h2>More Templates</h2>
            <p>Explore other popular mockups from our collection.</p>
            <div style="margin-top: 20px;">
                <a href="/templates/" style="color:#000; font-weight:600;">View All Templates &rarr;</a>
            </div>
        </div>
    </main>
    
    <footer style="margin-top: 60px; padding-top: 20px; border-top: 1px solid #eee; text-align: center; color: #666;">
        <p>&copy; {2026} Vizu.ink. All rights reserved.</p>
    </footer>
</body>
</html>"""

    return HttpResponse(html)

