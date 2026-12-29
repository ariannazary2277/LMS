"""Admin panel URLs, mounted at /api/admin/ (see lms_project/urls.py)."""
from django.urls import path

from .admin_views import (
    AdminCourseListView,
    AdminCourseSetActiveView,
    AdminLogListView,
    AdminRegistrationDecisionView,
    AdminRegistrationListView,
    AdminUserListView,
    AdminUserSetActiveView,
)

urlpatterns = [
    path("users/", AdminUserListView.as_view(), name="admin_users"),
    path("users/<int:pk>/set-active/", AdminUserSetActiveView.as_view(), name="admin_user_set_active"),
    path("registrations/", AdminRegistrationListView.as_view(), name="admin_registrations"),
    path(
        "registrations/<int:pk>/<str:decision>/",
        AdminRegistrationDecisionView.as_view(),
        name="admin_registration_decision",
    ),
    path("courses/", AdminCourseListView.as_view(), name="admin_courses"),
    path("courses/<int:pk>/set-active/", AdminCourseSetActiveView.as_view(), name="admin_course_set_active"),
    path("logs/", AdminLogListView.as_view(), name="admin_logs"),
]
