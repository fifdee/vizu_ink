from django.test import TestCase, override_settings


@override_settings(FRONTEND_URL='https://vizu.ink', ALLOWED_HOSTS=['api.vizu.ink', 'testserver'])
class PublicSeoTests(TestCase):
    def test_sitemap_contains_public_home_and_directory_not_api_domain(self):
        response = self.client.get('/sitemap.xml', HTTP_HOST='api.vizu.ink')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, '<loc>https://vizu.ink/</loc>')
        self.assertContains(response, '<loc>https://vizu.ink/templates/</loc>')
        self.assertContains(response, '<loc>https://vizu.ink/guides/etsy-digital-downloads/</loc>')
        self.assertNotContains(response, 'api.vizu.ink')

    def test_robots_points_to_public_sitemap(self):
        response = self.client.get('/robots.txt')
        self.assertContains(response, 'Sitemap: https://vizu.ink/sitemap.xml')
        self.assertContains(response, 'Disallow: /api/')

    def test_template_directory_has_public_canonical(self):
        response = self.client.get('/templates/')
        self.assertContains(response, '<link rel="canonical" href="https://vizu.ink/templates/">')
