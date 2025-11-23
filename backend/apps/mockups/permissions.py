"""
Custom permissions for mockups app.
"""
from rest_framework import permissions


class IsAdminOrReadOnly(permissions.BasePermission):
    """
    Permission allowing only admins to write, everyone to read public items.
    """

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return hasattr(request.user, 'profile') and request.user.profile.role == 'admin'


class IsOwnerOrAdminOrPublicReadOnly(permissions.BasePermission):
    """
    Permission allowing owners and admins full access,
    everyone to read public items.
    """

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            if obj.is_public:
                return True
            return obj.creator == request.user or (
                hasattr(request.user, 'profile') and request.user.profile.role == 'admin'
            )

        return obj.creator == request.user or (
            hasattr(request.user, 'profile') and request.user.profile.role == 'admin'
        )


class IsOwnerOrAdmin(permissions.BasePermission):
    """
    Permission allowing only owners and admins to access.
    """

    def has_object_permission(self, request, view, obj):
        return obj.creator == request.user or (
            hasattr(request.user, 'profile') and request.user.profile.role == 'admin'
        )


class IsAdmin(permissions.BasePermission):
    """
    Permission allowing only admins.
    """

    def has_permission(self, request, view):
        return hasattr(request.user, 'profile') and request.user.profile.role == 'admin'
