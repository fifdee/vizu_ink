
import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'mockup_generator.settings')
django.setup()

from apps.mockups.models import Mockup
from apps.authentication.models import UserProfile

print("Starting approval process...")

# Get all admin users
admin_profiles = UserProfile.objects.filter(role='admin')
admin_users = [p.user for p in admin_profiles]

print(f"Found {len(admin_users)} admin users.")

# Find pending mockups by these users
pending_mockups = Mockup.objects.filter(creator__in=admin_users, status='pending')
count = pending_mockups.count()

print(f"Found {count} pending mockups created by admins.")

# Update them
if count > 0:
    updated = pending_mockups.update(status='approved')
    print(f"Successfully approved {updated} mockups.")
else:
    print("No pending mockups to approve.")

print("Done.")
