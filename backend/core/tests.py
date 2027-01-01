from django.contrib.auth import get_user_model
from django.test import TestCase

from core.permissions import (
    IsCourseMemberOrProfessor,
    IsProfessor,
    IsStudentOrGuest,
    user_can_access_course,
)
from courses.models import Course, CourseMembership

User = get_user_model()


class _FakeRequest:
    def __init__(self, user):
        self.user = user


class PermissionHelperTests(TestCase):
    def setUp(self):
        self.professor = User.objects.create_user(
            username="ostad", password="123456", role="professor"
        )
        self.student = User.objects.create_user(
            username="daneshjoo", password="123456", role="student"
        )
        self.guest = User.objects.create_user(
            username="mehman", password="123456", role="guest"
        )
        self.course = Course.objects.create(
            title="Networks", professor=self.professor
        )

    def test_professor_can_access_own_course(self):
        self.assertTrue(user_can_access_course(self.professor, self.course))

    def test_student_without_membership_cannot_access(self):
        self.assertFalse(user_can_access_course(self.student, self.course))

    def test_guest_without_grant_cannot_access(self):
        self.assertFalse(user_can_access_course(self.guest, self.course))

    def test_approved_membership_grants_access(self):
        CourseMembership.objects.create(
            user=self.student, course=self.course, status="approved"
        )
        self.assertTrue(user_can_access_course(self.student, self.course))

    def test_pending_membership_does_not_grant_access(self):
        CourseMembership.objects.create(
            user=self.student, course=self.course, status="pending"
        )
        self.assertFalse(user_can_access_course(self.student, self.course))

    def test_is_professor_permission(self):
        self.assertTrue(IsProfessor().has_permission(_FakeRequest(self.professor), None))
        self.assertFalse(IsProfessor().has_permission(_FakeRequest(self.student), None))

    def test_is_student_or_guest_permission(self):
        self.assertTrue(IsStudentOrGuest().has_permission(_FakeRequest(self.student), None))
        self.assertTrue(IsStudentOrGuest().has_permission(_FakeRequest(self.guest), None))
        self.assertFalse(IsStudentOrGuest().has_permission(_FakeRequest(self.professor), None))

    def test_object_permission_for_member(self):
        CourseMembership.objects.create(
            user=self.student, course=self.course, status="approved"
        )
        perm = IsCourseMemberOrProfessor()
        self.assertTrue(perm.has_object_permission(_FakeRequest(self.student), None, self.course))
        self.assertFalse(perm.has_object_permission(_FakeRequest(self.guest), None, self.course))


# ---------------------------------------------------------------------------
# New coverage (2026-12-30): admin oversight + guest access helpers.
# ---------------------------------------------------------------------------

class AdminAndGuestPermissionTests(TestCase):
    """user_can_access_course: admin oversight, guest only via grant."""

    def setUp(self):
        self.admin = User.objects.create_user(
            username="admin", password="123456", role="admin", is_staff=True)
        self.professor = User.objects.create_user(
            username="ostad", password="123456", role="professor")
        self.student = User.objects.create_user(
            username="daneshjoo", password="123456", role="student")
        self.guest = User.objects.create_user(
            username="mehman", password="123456", role="guest")
        self.course = Course.objects.create(
            title="Networks", professor=self.professor)

    def test_admin_can_access_any_course(self):
        self.assertTrue(user_can_access_course(self.admin, self.course))

    def test_guest_without_grant_cannot_access_but_grant_opens_it(self):
        self.assertFalse(user_can_access_course(self.guest, self.course))
        CourseMembership.objects.create(
            user=self.guest, course=self.course, status="approved",
            granted_directly=True)
        self.assertTrue(user_can_access_course(self.guest, self.course))

    def test_rejected_membership_does_not_grant_access(self):
        CourseMembership.objects.create(
            user=self.student, course=self.course, status="rejected")
        self.assertFalse(user_can_access_course(self.student, self.course))

    def test_inactive_course_blocks_member_but_not_owner_or_admin(self):
        # Deactivation closes the course to members (content and exams
        # both go through this helper); owner/admin oversight remains.
        CourseMembership.objects.create(
            user=self.student, course=self.course, status="approved")
        self.course.is_active = False
        self.course.save(update_fields=["is_active"])
        self.assertFalse(user_can_access_course(self.student, self.course))
        self.assertTrue(user_can_access_course(self.professor, self.course))
        self.assertTrue(user_can_access_course(self.admin, self.course))

    def test_unauthenticated_user_cannot_access(self):
        from django.contrib.auth.models import AnonymousUser
        self.assertFalse(user_can_access_course(AnonymousUser(), self.course))


# ---------------------------------------------------------------------------
# New coverage (2027-01-01): user-visible API errors are formal Persian.
# ---------------------------------------------------------------------------

class PersianErrorMessageTests(TestCase):
    """API errors the frontend shows verbatim must be formal Persian."""

    def setUp(self):
        from django.core.cache import cache
        from rest_framework.test import APIClient

        cache.clear()
        self.client = APIClient()
        self.professor = User.objects.create_user(
            username="ostad", password="Str0ng!Passw0rd", role="professor")
        self.student = User.objects.create_user(
            username="daneshjoo", password="Str0ng!Passw0rd", role="student")
        self.course = Course.objects.create(
            title="Networks", professor=self.professor)

    def test_unauthenticated_error_is_persian(self):
        resp = self.client.get("/api/courses/")
        self.assertEqual(resp.status_code, 401)
        self.assertIn("برای دسترسی باید وارد شوید", resp.data["detail"])

    def test_login_with_wrong_password_is_persian(self):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": "daneshjoo", "password": "wrong-password"},
            format="json")
        self.assertEqual(resp.status_code, 401)
        self.assertIn("نام کاربری یا رمز عبور نامعتبر است", str(resp.data["detail"]))

    def test_non_member_course_access_is_persian(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/")
        self.assertEqual(resp.status_code, 403)
        self.assertIn("به این دوره دسترسی ندارید", resp.data["detail"])

    def test_duplicate_username_register_is_persian(self):
        resp = self.client.post(
            "/api/auth/register/",
            {"username": "daneshjoo", "password": "Str0ng!Passw0rd",
             "full_name": "دانشجو", "role": "student"},
            format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("کاربری با آن نام کاربری وجود دارد", str(resp.data["username"]))

    def test_duplicate_access_request_is_persian(self):
        self.client.force_authenticate(user=self.student)
        url = f"/api/courses/{self.course.id}/request-access/"
        resp = self.client.post(url, {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        resp = self.client.post(url, {}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("درخواست شما در انتظار بررسی است", resp.data["detail"])

    def test_inactive_course_request_is_persian(self):
        self.course.is_active = False
        self.course.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/request-access/", {}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("این دوره فعال نیست", resp.data["detail"])

    def test_access_request_notification_is_persian(self):
        from exams.models import Notification

        self.client.force_authenticate(user=self.student)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/request-access/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        note = Notification.objects.get(user=self.professor)
        self.assertIn("دوره", note.title)
        self.assertNotIn("کورس", note.title)
        self.assertIn("دوره", note.message)
        self.assertNotIn("requested access", note.message)
