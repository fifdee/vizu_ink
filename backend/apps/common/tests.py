from types import SimpleNamespace

from django.contrib.auth.models import AnonymousUser
from django.test import SimpleTestCase

from .views import AdminFeedbackDeleteView, AdminFeedbackListView, AdminFeedbackRespondView


class FeedbackPermissionTests(SimpleTestCase):
    def test_feedback_management_keeps_the_staff_permission_boundary(self):
        for view_class in (AdminFeedbackListView, AdminFeedbackRespondView, AdminFeedbackDeleteView):
            view = view_class()
            for user, allowed in (
                (AnonymousUser(), False),
                (SimpleNamespace(is_staff=False, profile=SimpleNamespace(role='admin')), False),
                (SimpleNamespace(is_staff=True), True),
            ):
                with self.subTest(view=view_class.__name__, user=user):
                    request = SimpleNamespace(user=user)
                    self.assertEqual(all(p.has_permission(request, view) for p in view.get_permissions()), allowed)
