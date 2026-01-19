"""
Admin configuration for mockups app.
"""
from django.contrib import admin
from .models import Mockup, MockupLayer, TaskStatistic


admin.site.register(TaskStatistic)

class MockupLayerInline(admin.TabularInline):
    model = MockupLayer
    extra = 0


@admin.register(Mockup)
class MockupAdmin(admin.ModelAdmin):
    list_display = ('id', 'creator', 'is_public', 'created_at')
    list_filter = ('is_public', 'created_at', 'creator')
    search_fields = ('creator__username',)
    readonly_fields = ('created_at', 'updated_at')
    inlines = [MockupLayerInline]
    fieldsets = (
        ('Podstawowe informacje', {
            'fields': ('creator',)
        }),
        ('Obrazy (Paths)', {
            'fields': ('base_image_path', 'medium_base_image_path', 'upscaled_base_image_path', 'thumbnail_path', 'preview_thumbnail_path')
        }),
        ('Upscale status', {
            'fields': ('upscale_status',)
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


