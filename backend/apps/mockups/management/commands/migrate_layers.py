from django.core.management.base import BaseCommand
from apps.mockups.models import Mockup, MockupLayer

class Command(BaseCommand):
    help = 'Migrates existing Mockup data to MockupLayer'

    def handle(self, *args, **options):
        mockups = Mockup.objects.all()
        count = 0
        for mockup in mockups:
            # Check if layer already exists to avoid duplication if run multiple times
            if mockup.layers.exists():
                continue
            
            # Create layer from existing data
            if mockup.mask_image or mockup.config_json:
                MockupLayer.objects.create(
                    mockup=mockup,
                    mask_image=mockup.mask_image,
                    config_json=mockup.config_json or {},
                    order=0
                )
                count += 1
                self.stdout.write(self.style.SUCCESS(f'Migrated mockup {mockup.id}'))
        
        self.stdout.write(self.style.SUCCESS(f'Successfully migrated {count} mockups'))
