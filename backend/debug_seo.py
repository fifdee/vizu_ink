import os
import django
import sys

# Setup Django
sys.path.append(os.getcwd())
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'mockup_generator.settings')
django.setup()

from apps.mockups.models import Mockup

try:
    m = Mockup.objects.get(id=61)
    print(f"Mockup 61 found:")
    print(f"  ID: {m.id}")
    print(f"  is_public: {m.is_public}")
    print(f"  status: '{m.status}'")
    print(f"  slug: '{m.slug}'")
    
    # Check filters
    match_public = Mockup.objects.filter(id=61, is_public=True).exists()
    match_status = Mockup.objects.filter(id=61, status='approved').exists()
    match_both = Mockup.objects.filter(id=61, is_public=True, status='approved').exists()
    
    print(f"  Matches is_public=True: {match_public}")
    print(f"  Matches status='approved': {match_status}")
    print(f"  Matches BOTH: {match_both}")
    
except Mockup.DoesNotExist:
    print("Mockup 61 DOES NOT EXIST")
    
# Debug all approved
count = Mockup.objects.filter(is_public=True, status='approved').count()
print(f"Total approved public mockups: {count}")
if count > 0:
    first = Mockup.objects.filter(is_public=True, status='approved').first()
    print(f"Example approved ID: {first.id}")
