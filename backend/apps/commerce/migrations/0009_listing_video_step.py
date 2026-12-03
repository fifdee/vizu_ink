from django.db import migrations
from django.db.models import F


def add_video_step(apps, schema_editor):
    drafts = apps.get_model('commerce', 'ListingDraft').objects.using(schema_editor.connection.alias)
    drafts.filter(step__in=[3, 4]).update(step=F('step') + 1)


def remove_video_step(apps, schema_editor):
    drafts = apps.get_model('commerce', 'ListingDraft').objects.using(schema_editor.connection.alias)
    drafts.filter(step=3).update(step=2)
    drafts.filter(step__in=[4, 5]).update(step=F('step') - 1)


class Migration(migrations.Migration):
    dependencies = [('commerce', '0008_driveproductupload')]
    operations = [migrations.RunPython(add_video_step, remove_video_step)]
