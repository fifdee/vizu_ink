"""
Admin configuration for mockups app.
"""
from django.contrib import admin
from .models import Mockup


@admin.register(Mockup)
class MockupAdmin(admin.ModelAdmin):
    list_display = ('id', 'creator', 'is_public', 'created_at')
    list_filter = ('is_public', 'created_at', 'creator')
    search_fields = ('creator__username',)
    readonly_fields = ('created_at', 'updated_at', 'base_image_url', 'thumbnail')
    filter_horizontal = ()
    fieldsets = (
        ('Podstawowe informacje', {
            'fields': ('creator',)
        }),
        ('Obrazy', {
            'fields': ('base_image', 'base_image_url', 'thumbnail')
        }),
        ('Konfiguracja', {
            'fields': ('config_json',)
        }),
        ('Widoczność', {
            'fields': ('is_public',)
        }),
        ('Status', {
            'fields': ('status',)
        }),
        ('Daty', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )

    def get_readonly_fields(self, request, obj=None):
        if not request.user.is_superuser:
            return self.readonly_fields + ('creator',)
        return self.readonly_fields
