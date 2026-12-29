from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import CourseViewSet, MaterialViewSet, MembershipViewSet

# SimpleRouter (not DefaultRouter): DefaultRouter's API-root view would
# shadow GET /api/courses/ with a root listing instead of the course list.
router = SimpleRouter()
router.register(r"", CourseViewSet, basename="course")

urlpatterns = [
    # Membership approve / reject (nested under a course).
    path(
        "<int:course_pk>/requests/<int:pk>/approve/",
        MembershipViewSet.as_view({"post": "approve"}),
        name="membership-approve",
    ),
    path(
        "<int:course_pk>/requests/<int:pk>/reject/",
        MembershipViewSet.as_view({"post": "reject"}),
        name="membership-reject",
    ),
    # Materials nested under a course.
    path(
        "<int:course_pk>/materials/",
        MaterialViewSet.as_view({"get": "list", "post": "create"}),
        name="material-list",
    ),
    path(
        "<int:course_pk>/materials/<int:pk>/",
        MaterialViewSet.as_view({"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}),
        name="material-detail",
    ),
    path(
        "<int:course_pk>/materials/<int:pk>/download/",
        MaterialViewSet.as_view({"get": "download"}),
        name="material-download",
    ),
]

urlpatterns += router.urls
