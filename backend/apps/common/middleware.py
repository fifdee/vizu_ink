"""
Custom middleware for UTF-8 encoding.
"""
from django.utils.deprecation import MiddlewareMixin


class UTF8Middleware(MiddlewareMixin):
    """
    Middleware to ensure all responses use UTF-8 encoding.
    """

    def process_response(self, request, response):
        # Set UTF-8 charset for text/* content types
        content_type = response.get('Content-Type', '')

        if content_type.startswith('text/') and 'charset' not in content_type:
            response['Content-Type'] = f'{content_type}; charset=utf-8'

        # Ensure JSON responses use UTF-8
        if content_type.startswith('application/json'):
            if 'charset' not in content_type:
                response['Content-Type'] = 'application/json; charset=utf-8'

        return response


class CORPMiddleware(MiddlewareMixin):
    """
    Middleware to add Cross-Origin-Resource-Policy header to responses.
    This is required for resources to be loaded by pages with COEP: require-corp.
    """

    def process_response(self, request, response):
        response["Cross-Origin-Resource-Policy"] = "cross-origin"
        return response
