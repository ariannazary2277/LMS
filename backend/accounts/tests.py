from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

User = get_user_model()


class AuthFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_register_login_and_me(self):
        resp = self.client.post(
            "/api/auth/register/",
            {"username": "daneshjoo1", "password": "Str0ng!Passw0rd",
             "full_name": "Daneshjoo Yek", "email": "d1@example.com", "role": "student"},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["username"], "daneshjoo1")
        # Password must be hashed, never stored plaintext.
        user = User.objects.get(username="daneshjoo1")
        self.assertNotEqual(user.password, "secret123")
        self.assertTrue(user.check_password("Str0ng!Passw0rd"))

        resp = self.client.post(
            "/api/auth/login/",
            {"username": "daneshjoo1", "password": "Str0ng!Passw0rd"}, format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertIn("access", resp.data)
        self.assertIn("refresh", resp.data)
        self.assertEqual(resp.data["user"]["role"], "student")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        resp = self.client.get("/api/auth/me/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["username"], "daneshjoo1")

    def test_wrong_password_rejected(self):
        User.objects.create_user(username="u1", password="secret123")
        resp = self.client.post(
            "/api/auth/login/", {"username": "u1", "password": "wrongpass"}, format="json"
        )
        self.assertEqual(resp.status_code, 401)

    def test_register_rejects_short_password_and_bad_role(self):
        resp = self.client.post(
            "/api/auth/register/",
            {"username": "u2", "password": "123", "role": "student"}, format="json",
        )
        self.assertEqual(resp.status_code, 400)
        resp = self.client.post(
            "/api/auth/register/",
            {"username": "u3", "password": "secret123", "role": "admin"}, format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_profile_update(self):
        user = User.objects.create_user(username="u4", password="secret123", role="student")
        self.client.force_authenticate(user=user)
        resp = self.client.put(
            "/api/auth/profile/",
            {"full_name": "New Name", "email": "new@example.com",
             "student_number": "123", "teacher_code": ""}, format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        user.refresh_from_db()
        self.assertEqual(user.full_name, "New Name")

    def test_password_reset_flow(self):
        User.objects.create_user(username="u5", password="secret123", email="u5@example.com")
        resp = self.client.post(
            "/api/auth/password-reset/request/", {"username": "u5"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        code = resp.data.get("demo_code")
        self.assertIsNotNone(code)
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"username": "u5", "code": code, "new_password": "newsecret123"}, format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(
            "/api/auth/login/", {"username": "u5", "password": "newsecret123"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        # Wrong code is rejected.
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"username": "u5", "code": "000000", "new_password": "another123"}, format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_logout_blacklists_refresh_token(self):
        User.objects.create_user(username="u6", password="secret123")
        resp = self.client.post(
            "/api/auth/login/", {"username": "u6", "password": "secret123"}, format="json"
        )
        refresh = resp.data["refresh"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        resp = self.client.post("/api/auth/logout/", {"refresh": refresh}, format="json")
        self.assertIn(resp.status_code, (200, 205))
        resp = self.client.post("/api/auth/token/refresh/", {"refresh": refresh}, format="json")
        self.assertEqual(resp.status_code, 401)


class AdminPanelTests(TestCase):
    """UC-24/UC-25/UC-26 + UC-06/UC-07: the system-admin panel API."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="admin", password="x", role="admin", is_staff=True
        )
        self.student = User.objects.create_user(
            username="daneshjoo1", password="x", role="student"
        )

    def test_non_admin_cannot_use_admin_endpoints(self):
        self.client.force_authenticate(user=self.student)
        for url in ("/api/admin/users/", "/api/admin/courses/", "/api/admin/logs/",
                    "/api/admin/registrations/"):
            self.assertEqual(self.client.get(url).status_code, 403, url)

    def test_admin_lists_users_and_deactivates(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/api/admin/users/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 2)
        resp = self.client.post(
            f"/api/admin/users/{self.student.id}/set-active/",
            {"is_active": False}, format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        self.student.refresh_from_db()
        self.assertFalse(self.student.is_active)
        # Deactivated user can no longer log in.
        resp = self.client.post(
            "/api/auth/login/", {"username": "daneshjoo1", "password": "x"}, format="json"
        )
        self.assertEqual(resp.status_code, 401)
        # Admin cannot deactivate their own account.
        resp = self.client.post(
            f"/api/admin/users/{self.admin.id}/set-active/",
            {"is_active": False}, format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_admin_registration_approval(self):
        from django.test import override_settings

        with override_settings(ADMIN_APPROVAL_REQUIRED=True):
            resp = self.client.post(
                "/api/auth/register/",
                {"username": "new1", "password": "Str0ng!Passw0rd", "role": "student"},
                format="json",
            )
            self.assertEqual(resp.status_code, 201, resp.content)
            user = User.objects.get(username="new1")
            self.assertEqual(user.approval_status, "pending")
            self.assertFalse(user.is_active)
            # Pending user cannot log in yet.
            resp = self.client.post(
                "/api/auth/login/", {"username": "new1", "password": "Str0ng!Passw0rd"}, format="json"
            )
            self.assertEqual(resp.status_code, 401)
            self.client.force_authenticate(user=self.admin)
            resp = self.client.get("/api/admin/registrations/")
            self.assertEqual(resp.data["count"], 1)
            resp = self.client.post(f"/api/admin/registrations/{user.id}/approve/", format="json")
            self.assertEqual(resp.status_code, 200, resp.content)
            user.refresh_from_db()
            self.assertEqual(user.approval_status, "approved")
            self.assertTrue(user.is_active)
            # A second decision is rejected.
            resp = self.client.post(f"/api/admin/registrations/{user.id}/approve/", format="json")
            self.assertEqual(resp.status_code, 400)

    def test_admin_logs_record_activity(self):
        self.client.force_authenticate(user=self.admin)
        self.client.post(
            f"/api/admin/users/{self.student.id}/set-active/",
            {"is_active": False}, format="json",
        )
        resp = self.client.get("/api/admin/logs/")
        self.assertEqual(resp.status_code, 200)
        actions = [row["action"] for row in resp.data["results"]]
        self.assertIn("admin_user_set_active", actions)
        resp = self.client.get("/api/admin/logs/?action=admin_user_set_active")
        self.assertEqual(resp.data["count"], 1)


# ---------------------------------------------------------------------------
# New coverage (2026-12-30): gaps found by auditing the 46 existing tests
# against UC-01..UC-26 (docs/USE_CASE_MAP.md) and proposal 5.1-5.3.
# ---------------------------------------------------------------------------
from django.core.cache import cache
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from datetime import timedelta

from accounts.models import ResetCode
from courses.models import Course, CourseMembership
from exams.models import Notification


def _clear_throttle():
    # Auth endpoints are throttled at 60/min per IP; each test clears the
    # counter so the suite never trips it by volume alone.
    cache.clear()


class RegisterEdgeTests(TestCase):
    """UC-01: duplicate username / missing fields / invalid input."""

    def setUp(self):
        self.client = APIClient()
        _clear_throttle()

    def _register(self, **overrides):
        payload = {"username": "newuser", "password": "Str0ng!Passw0rd",
                   "full_name": "New User", "email": "n@example.com", "role": "student"}
        payload.update(overrides)
        return self.client.post("/api/auth/register/", payload, format="json")

    def test_duplicate_username_rejected(self):
        self.assertEqual(self._register().status_code, 201)
        resp = self._register(email="other@example.com")
        self.assertEqual(resp.status_code, 400, resp.content)
        self.assertEqual(User.objects.filter(username="newuser").count(), 1)

    def test_missing_username_rejected(self):
        resp = self.client.post(
            "/api/auth/register/",
            {"password": "Str0ng!Passw0rd", "role": "student"}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_missing_password_rejected(self):
        resp = self.client.post(
            "/api/auth/register/",
            {"username": "nopass", "role": "student"}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_invalid_email_rejected(self):
        resp = self._register(email="not-an-email")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_all_numeric_password_rejected(self):
        resp = self._register(password="12345678")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_guest_role_can_register(self):
        resp = self._register(username="guest1", role="guest")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["role"], "guest")


class LoginEdgeTests(TestCase):
    """UC-02: inactive account, unauthenticated /me, token refresh."""

    def setUp(self):
        self.client = APIClient()
        _clear_throttle()
        self.user = User.objects.create_user(
            username="u1", password="secret123", role="student")

    def test_inactive_account_cannot_log_in(self):
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])
        resp = self.client.post(
            "/api/auth/login/", {"username": "u1", "password": "secret123"}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_unknown_username_rejected(self):
        resp = self.client.post(
            "/api/auth/login/", {"username": "nobody", "password": "secret123"}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_me_requires_authentication(self):
        resp = self.client.get("/api/auth/me/")
        self.assertEqual(resp.status_code, 401)

    def test_refresh_with_invalid_token_rejected(self):
        resp = self.client.post(
            "/api/auth/token/refresh/", {"refresh": "not-a-token"}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_refresh_with_valid_token_returns_new_access(self):
        resp = self.client.post(
            "/api/auth/login/", {"username": "u1", "password": "secret123"}, format="json")
        self.assertEqual(resp.status_code, 200)
        resp = self.client.post(
            "/api/auth/token/refresh/", {"refresh": resp.data["refresh"]}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertIn("access", resp.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 200)


class PasswordResetEdgeTests(TestCase):
    """UC-03: unknown user, expired code, code reuse, old password."""

    def setUp(self):
        self.client = APIClient()
        _clear_throttle()
        self.user = User.objects.create_user(
            username="u5", password="secret123", email="u5@example.com")

    def test_request_for_unknown_user_is_generic(self):
        # UC-03 (tex): a non-revealing generic message, NOT a 404 that
        # would confirm whether the username exists.
        resp = self.client.post(
            "/api/auth/password-reset/request/", {"username": "ghost"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertNotIn("demo_code", resp.data)
        self.assertEqual(ResetCode.objects.filter(user__username="ghost").count(), 0)

    def test_expired_code_rejected_and_password_unchanged(self):
        code = ResetCode.create_for_user(self.user)
        code.expires_at = timezone.now() - timedelta(minutes=1)
        code.save(update_fields=["expires_at"])
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"username": "u5", "code": code.code, "new_password": "newsecret123"},
            format="json")
        self.assertEqual(resp.status_code, 400, resp.content)
        self.assertTrue(User.objects.get(username="u5").check_password("secret123"))

    def test_code_cannot_be_reused_after_success(self):
        resp = self.client.post(
            "/api/auth/password-reset/request/", {"username": "u5"}, format="json")
        code = resp.data["demo_code"]
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"username": "u5", "code": code, "new_password": "newsecret123"},
            format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"username": "u5", "code": code, "new_password": "another123"},
            format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_old_password_stops_working_after_reset(self):
        resp = self.client.post(
            "/api/auth/password-reset/request/", {"username": "u5"}, format="json")
        self.client.post(
            "/api/auth/password-reset/confirm/",
            {"username": "u5", "code": resp.data["demo_code"], "new_password": "newsecret123"},
            format="json")
        resp = self.client.post(
            "/api/auth/login/", {"username": "u5", "password": "secret123"}, format="json")
        self.assertEqual(resp.status_code, 401)
        resp = self.client.post(
            "/api/auth/login/", {"username": "u5", "password": "newsecret123"}, format="json")
        self.assertEqual(resp.status_code, 200)


class ProfileEdgeTests(TestCase):
    """UC-04: username/role are not changeable via the profile endpoint."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="u4", password="secret123", role="student",
            full_name="Old Name", email="old@example.com")
        self.client.force_authenticate(user=self.user)

    def test_username_and_role_cannot_be_changed(self):
        resp = self.client.put(
            "/api/auth/profile/",
            {"username": "hacker", "role": "admin", "full_name": "New Name",
             "email": "new@example.com", "student_number": "1", "teacher_code": ""},
            format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.user.refresh_from_db()
        self.assertEqual(self.user.username, "u4")
        self.assertEqual(self.user.role, "student")
        self.assertEqual(self.user.full_name, "New Name")

    def test_invalid_email_rejected(self):
        resp = self.client.put(
            "/api/auth/profile/",
            {"full_name": "X", "email": "not-an-email",
             "student_number": "", "teacher_code": ""}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_profile_requires_authentication(self):
        self.client.force_authenticate(user=None)
        resp = self.client.put(
            "/api/auth/profile/", {"full_name": "X"}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_patch_updates_only_given_fields(self):
        resp = self.client.patch(
            "/api/auth/profile/", {"full_name": "Patched"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.user.refresh_from_db()
        self.assertEqual(self.user.full_name, "Patched")
        self.assertEqual(self.user.email, "old@example.com")


class LogoutEdgeTests(TestCase):
    """UC-05: logout with an invalid or missing refresh token."""

    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(username="u6", password="secret123")
        self.client.force_authenticate(user=self.user)

    def test_logout_with_invalid_refresh_token(self):
        resp = self.client.post(
            "/api/auth/logout/", {"refresh": "not-a-token"}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_logout_without_refresh_token(self):
        resp = self.client.post("/api/auth/logout/", {}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)


class RegistrationRejectTests(TestCase):
    """UC-06/UC-07: admin rejects a pending registration (approve covered
    by AdminPanelTests.test_admin_registration_approval)."""

    def setUp(self):
        self.client = APIClient()
        _clear_throttle()
        self.admin = User.objects.create_user(
            username="admin", password="x", role="admin", is_staff=True)

    def _pending_user(self, username="new1"):
        with override_settings(ADMIN_APPROVAL_REQUIRED=True):
            resp = self.client.post(
                "/api/auth/register/",
                {"username": username, "password": "Str0ng!Passw0rd", "role": "student"},
                format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        return User.objects.get(username=username)

    def test_reject_flow(self):
        user = self._pending_user()
        self.client.force_authenticate(user=self.admin)
        resp = self.client.post(f"/api/admin/registrations/{user.id}/reject/", format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        user.refresh_from_db()
        self.assertEqual(user.approval_status, "rejected")
        self.assertFalse(user.is_active)
        # A rejected user cannot log in.
        resp = self.client.post(
            "/api/auth/login/", {"username": "new1", "password": "Str0ng!Passw0rd"}, format="json")
        self.assertEqual(resp.status_code, 401)

    def test_second_decision_after_reject_rejected(self):
        user = self._pending_user()
        self.client.force_authenticate(user=self.admin)
        self.client.post(f"/api/admin/registrations/{user.id}/reject/", format="json")
        for decision in ("approve", "reject"):
            resp = self.client.post(
                f"/api/admin/registrations/{user.id}/{decision}/", format="json")
            self.assertEqual(resp.status_code, 400, (decision, resp.content))

    def test_non_admin_cannot_reject_registration(self):
        user = self._pending_user()
        student = User.objects.create_user(username="s1", password="x", role="student")
        self.client.force_authenticate(user=student)
        resp = self.client.post(f"/api/admin/registrations/{user.id}/reject/", format="json")
        self.assertEqual(resp.status_code, 403)


class DashboardTests(TestCase):
    """UC-08: the dashboard data (course list + notifications) is
    role-based — each role sees only its own courses and notifications."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(username="admin", password="x", role="admin", is_staff=True)
        self.professor = User.objects.create_user(username="ostad1", password="x", role="professor")
        self.professor2 = User.objects.create_user(username="ostad2", password="x", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="x", role="student")
        self.guest = User.objects.create_user(username="mehman1", password="x", role="guest")
        self.course1 = Course.objects.create(title="Networks", professor=self.professor)
        self.course2 = Course.objects.create(title="Databases", professor=self.professor2)
        CourseMembership.objects.create(user=self.student, course=self.course1, status="approved")
        CourseMembership.objects.create(user=self.guest, course=self.course1, status="approved")
        Notification.objects.create(user=self.student, title="For student", message="hi")
        Notification.objects.create(user=self.professor, title="For professor", message="hi")

    def _course_ids(self, user):
        self.client.force_authenticate(user=user)
        resp = self.client.get("/api/courses/")
        self.assertEqual(resp.status_code, 200, resp.content)
        return {c["id"] for c in resp.data["results"]}

    def test_professor_sees_only_own_courses(self):
        self.assertEqual(self._course_ids(self.professor), {self.course1.id})
        self.assertEqual(self._course_ids(self.professor2), {self.course2.id})

    def test_student_and_guest_see_only_approved_courses(self):
        self.assertEqual(self._course_ids(self.student), {self.course1.id})
        self.assertEqual(self._course_ids(self.guest), {self.course1.id})

    def test_admin_course_list_is_empty_but_admin_panel_lists_all(self):
        # /api/courses/ is the role dashboard list (admin has no memberships);
        # the admin panel endpoint is where the admin sees every course.
        self.assertEqual(self._course_ids(self.admin), set())
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/api/admin/courses/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual({c["id"] for c in resp.data["results"]}, {self.course1.id, self.course2.id})

    def test_each_role_sees_only_own_notifications(self):
        for user, title in ((self.student, "For student"), (self.professor, "For professor")):
            self.client.force_authenticate(user=user)
            resp = self.client.get("/api/notifications/")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual([n["title"] for n in resp.data["results"]], [title])
        self.client.force_authenticate(user=self.guest)
        resp = self.client.get("/api/notifications/")
        self.assertEqual(resp.data["results"], [])


class SeedDemoTests(TestCase):
    """seed_demo: creates the four demo accounts and is idempotent."""

    def test_seed_creates_demo_accounts_and_data(self):
        call_command("seed_demo")
        for username, role in (("admin", "admin"), ("ostad1", "professor"),
                               ("daneshjoo1", "student"), ("mehman1", "guest")):
            user = User.objects.get(username=username)
            self.assertEqual(user.role, role)
            self.assertTrue(user.check_password("123456"))
            self.assertTrue(user.is_active)
        self.assertTrue(User.objects.filter(username="pending1").exists())
        self.assertEqual(Course.objects.count(), 2)

    def test_seed_is_idempotent_on_second_run(self):
        call_command("seed_demo")
        counts = (User.objects.count(), Course.objects.count())
        call_command("seed_demo")
        self.assertEqual((User.objects.count(), Course.objects.count()), counts)
        for username in ("admin", "ostad1", "daneshjoo1", "mehman1"):
            self.assertEqual(User.objects.filter(username=username).count(), 1)

    def test_demo_accounts_can_log_in(self):
        call_command("seed_demo")
        _clear_throttle()
        for username in ("admin", "ostad1", "daneshjoo1", "mehman1"):
            resp = self.client.post(
                "/api/auth/login/", {"username": username, "password": "123456"}, format="json")
            self.assertEqual(resp.status_code, 200, (username, resp.content))
