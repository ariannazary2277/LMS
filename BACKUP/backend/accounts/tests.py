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
