
import os
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'mockup_generator.settings')
django.setup()

from django.contrib.auth import get_user_model
from allauth.account.models import EmailAddress

User = get_user_model()

# 1. Update Admin email to avoid conflict
try:
    admin = User.objects.get(id=2)
    if admin.email == 'fifdee@outlook.com':
        print("Renaming duplicate admin email...")
        admin.email = 'admin@example.com'
        admin.save()
        print("Admin email updated to admin@example.com")
except User.DoesNotExist:
    pass

# 2. Fix Real User
try:
    user = User.objects.get(id=1) # fifdee
    print(f"Fixing user: {user.username} ({user.email})")
    
    email_record, created = EmailAddress.objects.get_or_create(
        user=user, 
        email=user.email,
        defaults={'verified': False, 'primary': True}
    )
    
    if created:
        print(f"--> SUCCESS: Created EmailAddress for {user.email}")
    else:
        print(f"--> EmailAddress already exists.")

except User.DoesNotExist:
    print("User ID 1 not found")
