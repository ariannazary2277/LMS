"""Role-based permissions shared by all apps.

Roles: professor (استاد), student (دانشجو), guest student
(دانشجوی مهمان — access only to courses explicitly granted), and
system admin (مدیر سامانه, UC-24..UC-26) who manages users, courses,
library moderation and activity logs via the /api/admin/ endpoints
(and can also use Django's built-in admin site).
"""
from rest_framework.permissions import BasePermission


def user_can_access_course(user, course):
    """True if ``user`` may view a course's content/exams.

    - The course's professor always can.
    - An admin can view any course (read-only oversight).
    - Any other user needs an *approved* CourseMembership for the course.
      Guests only ever get access through an explicit (direct) grant or an
      approved request, exactly like students — they have no blanket access.
    - A deactivated course (``is_active=False``) is closed to members:
      it already disappears from their lists, and its content/exams must
      not stay reachable by direct URL. Owner and admin keep access so
      the course can be inspected and reactivated.
    """
    if not user or not user.is_authenticated:
        return False
    if course.professor_id == user.id:
        return True
    if user.role == "admin" or user.is_superuser:
        return True
    if not course.is_active:
        return False
    from courses.models import CourseMembership

    return CourseMembership.objects.filter(
        user=user, course=course, status=CourseMembership.Status.APPROVED
    ).exists()


class IsAdmin(BasePermission):
    """Only users whose role is system admin (or Django superusers)."""

    message = "فقط مدیر سامانه می‌تواند این کار را انجام دهد."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.role == "admin" or request.user.is_superuser)
        )


class IsProfessor(BasePermission):
    """Only users whose role is professor."""

    message = "فقط اساتید می‌توانند این کار را انجام دهند."

    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and request.user.role == "professor"
        )


class IsStudentOrGuest(BasePermission):
    """Only students and guest students."""

    message = "فقط دانشجویان می‌توانند این کار را انجام دهند."

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in ("student", "guest")
        )


class IsCourseMemberOrProfessor(BasePermission):
    """Object permission: professor of the course, or an approved member.

    Expects the view's object to be a Course, or to have a ``course``
    attribute (e.g. CourseMaterial / Exam).
    """

    message = "به این دوره دسترسی ندارید."

    def has_object_permission(self, request, view, obj):
        course = getattr(obj, "course", obj)
        return user_can_access_course(request.user, course)
