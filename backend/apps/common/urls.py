"""
URL patterns for the common app.
"""
from django.urls import path
from .views import SubmitFeedbackView, AdminFeedbackListView, AdminFeedbackRespondView, AdminFeedbackDeleteView

urlpatterns = [
    path('support/', SubmitFeedbackView.as_view(), name='submit-feedback'),
    path('admin/support/', AdminFeedbackListView.as_view(), name='admin-feedback-list'),
    path('admin/support/<int:pk>/respond/', AdminFeedbackRespondView.as_view(), name='admin-feedback-respond'),
    path('admin/support/<int:pk>/', AdminFeedbackDeleteView.as_view(), name='admin-feedback-delete'),
]
