from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from .models import Resource

User = get_user_model()


class LibraryTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.resource = Resource.objects.create(
            title="Computer Networking", author="Kurose", category="book", uploaded_by=self.professor
        )
        Resource.objects.create(
            title="Software Engineering Notes", author="Sommerville", category="notes", uploaded_by=self.professor
        )

    def test_search_by_title_and_author(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/?search=Networking")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["results"]), 1)
        resp = self.client.get("/api/library/resources/?search=Sommerville")
        self.assertEqual(len(resp.data["results"]), 1)
        resp = self.client.get("/api/library/resources/?category=notes")
        self.assertEqual(len(resp.data["results"]), 1)
        resp = self.client.get("/api/library/resources/?author=Kurose")
        self.assertEqual(len(resp.data["results"]), 1)

    def test_unauthenticated_download_denied(self):
        resp = self.client.get(f"/api/library/resources/{self.resource.id}/download/")
        self.assertEqual(resp.status_code, 401)

    def test_student_cannot_create_resource(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "Student Upload", "author": "x", "category": "other"}, format="json",
        )
        self.assertEqual(resp.status_code, 403)

    def test_professor_creates_resource_with_file_and_download(self):
        self.client.force_authenticate(user=self.professor)
        pdf = SimpleUploadedFile("book.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "New Book", "author": "A", "category": "book", "file": pdf},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        resource_id = resp.data["id"]
        # UC-18/UC-22: a professor upload is pending until an admin approves it.
        self.assertEqual(resp.data["status"], "pending")
        resp = self.client.get(f"/api/library/resources/{resource_id}/download/")
        self.assertEqual(resp.status_code, 404)
        admin = User.objects.create_user(username="admin", password="x", role="admin", is_staff=True)
        self.client.force_authenticate(user=admin)
        resp = self.client.post(f"/api/library/resources/{resource_id}/approve/")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["status"], "approved")
        resp = self.client.get(f"/api/library/resources/{resource_id}/download/")
        self.assertEqual(resp.status_code, 200)

    def test_moderation_reject_and_deactivate(self):
        admin = User.objects.create_user(username="admin", password="x", role="admin", is_staff=True)
        self.client.force_authenticate(user=admin)
        resp = self.client.get("/api/library/resources/moderation/")
        self.assertEqual(resp.status_code, 200)
        resp = self.client.post(
            f"/api/library/resources/{self.resource.id}/reject/", {"reason": "نامناسب"}, format="json"
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["status"], "rejected")
        # Rejected resources disappear from the public list.
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/?search=Networking")
        self.assertEqual(len(resp.data["results"]), 0)

    def test_student_cannot_moderate(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/library/resources/{self.resource.id}/approve/")
        self.assertEqual(resp.status_code, 403)

    def test_professor_cannot_edit_another_professors_resource(self):
        other = User.objects.create_user(username="ostad2", password="123456", role="professor")
        self.client.force_authenticate(user=other)
        resp = self.client.patch(
            f"/api/library/resources/{self.resource.id}/",
            {"title": "Hijacked"}, format="json",
        )
        self.assertEqual(resp.status_code, 403)
        resp = self.client.delete(f"/api/library/resources/{self.resource.id}/")
        self.assertEqual(resp.status_code, 403)
        self.resource.refresh_from_db()
        self.assertTrue(self.resource.is_active)

    def test_professor_sees_own_pending_resource(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "Pending Book", "author": "A", "category": "book"}, format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        resource_id = resp.data["id"]
        # The uploader can open their own pending resource...
        resp = self.client.get(f"/api/library/resources/{resource_id}/")
        self.assertEqual(resp.status_code, 200, resp.content)
        # ...but other users cannot see it until an admin approves it.
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f"/api/library/resources/{resource_id}/")
        self.assertEqual(resp.status_code, 404)

    def test_professor_cannot_toggle_is_active(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.patch(
            f"/api/library/resources/{self.resource.id}/",
            {"is_active": False}, format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        self.resource.refresh_from_db()
        self.assertTrue(self.resource.is_active)


# ---------------------------------------------------------------------------
# New coverage (2026-12-30): UC-20..UC-23 gaps (see docs/TESTING.md).
# ---------------------------------------------------------------------------
from .models import ModerationHistory


class LibraryEdgeTests(TestCase):
    """UC-20/UC-21: invalid input, pagination, combined filters, downloads."""

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.admin = User.objects.create_user(username="admin", password="x", role="admin", is_staff=True)
        self.resource = Resource.objects.create(
            title="Computer Networking", author="Kurose", category="book", uploaded_by=self.professor
        )

    def test_invalid_category_rejected(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "Bad", "author": "A", "category": "magazine"}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_invalid_file_type_rejected(self):
        self.client.force_authenticate(user=self.professor)
        bad = SimpleUploadedFile("evil.exe", b"xxx", content_type="application/octet-stream")
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "Bad", "author": "A", "category": "book", "file": bad},
            format="multipart")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_new_resource_not_in_public_list_until_approved(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "Fresh Book", "author": "A", "category": "book"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["status"], "pending")
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/?search=Fresh")
        self.assertEqual(resp.data["results"], [])

    def test_search_pagination(self):
        for i in range(20):
            Resource.objects.create(
                title=f"Book {i:02d}", author="Author", category="book",
                uploaded_by=self.professor)
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 21)
        self.assertEqual(len(resp.data["results"]), 20)
        self.assertIsNotNone(resp.data["next"])
        resp = self.client.get("/api/library/resources/?page=2")
        self.assertEqual(len(resp.data["results"]), 1)

    def test_combined_search_category_author_filters(self):
        Resource.objects.create(
            title="Networking Guide", author="Kurose", category="article",
            uploaded_by=self.professor)
        Resource.objects.create(
            title="Networking Guide", author="Other", category="book",
            uploaded_by=self.professor)
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(
            "/api/library/resources/?search=Networking&category=article&author=Kurose")
        self.assertEqual(len(resp.data["results"]), 1)
        self.assertEqual(resp.data["results"][0]["author"], "Kurose")
        resp = self.client.get(
            "/api/library/resources/?search=Networking&category=book&author=Kurose")
        self.assertEqual(len(resp.data["results"]), 1)
        self.assertEqual(resp.data["results"][0]["title"], "Computer Networking")

    def test_download_pending_resource_is_404(self):
        pending = Resource.objects.create(
            title="Pending", author="A", category="book",
            uploaded_by=self.professor, status="pending")
        for user in (self.student, self.professor):
            self.client.force_authenticate(user=user)
            resp = self.client.get(f"/api/library/resources/{pending.id}/download/")
            self.assertEqual(resp.status_code, 404, (user.username, resp.content))

    def test_student_can_download_approved_resource_with_file(self):
        self.client.force_authenticate(user=self.professor)
        pdf = SimpleUploadedFile("book.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        resp = self.client.post(
            "/api/library/resources/",
            {"title": "Shared Book", "author": "A", "category": "book", "file": pdf},
            format="multipart")
        resource_id = resp.data["id"]
        self.client.force_authenticate(user=self.admin)
        self.client.post(f"/api/library/resources/{resource_id}/approve/")
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f"/api/library/resources/{resource_id}/download/")
        self.assertEqual(resp.status_code, 200)


class LibraryModerationTests(TestCase):
    """UC-22/UC-23: owner edits, moderation history, deactivate/reactivate."""

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.professor2 = User.objects.create_user(username="ostad2", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.admin = User.objects.create_user(username="admin", password="x", role="admin", is_staff=True)
        self.resource = Resource.objects.create(
            title="Computer Networking", author="Kurose", category="book", uploaded_by=self.professor
        )

    def _moderate(self, action, resource_id=None):
        self.client.force_authenticate(user=self.admin)
        return self.client.post(
            f"/api/library/resources/{resource_id or self.resource.id}/{action}/",
            {"reason": "reviewed"}, format="json")

    def test_owner_can_update_resource(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.patch(
            f"/api/library/resources/{self.resource.id}/",
            {"title": "Networking, 8th ed."}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.resource.refresh_from_db()
        self.assertEqual(self.resource.title, "Networking, 8th ed.")

    def test_student_cannot_update_or_delete_resource(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.patch(
            f"/api/library/resources/{self.resource.id}/",
            {"title": "Hijacked"}, format="json")
        self.assertEqual(resp.status_code, 403)
        resp = self.client.delete(f"/api/library/resources/{self.resource.id}/")
        self.assertEqual(resp.status_code, 403)
        self.resource.refresh_from_db()
        self.assertTrue(self.resource.is_active)

    def test_owner_delete_removes_resource(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.delete(f"/api/library/resources/{self.resource.id}/")
        self.assertEqual(resp.status_code, 204, resp.content)
        self.assertFalse(Resource.objects.filter(pk=self.resource.pk).exists())
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/?search=Networking")
        self.assertEqual(resp.data["results"], [])

    def test_admin_delete_removes_resource(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.delete(f"/api/library/resources/{self.resource.id}/")
        self.assertEqual(resp.status_code, 204, resp.content)
        self.assertFalse(Resource.objects.filter(pk=self.resource.pk).exists())

    def test_other_professor_cannot_delete_resource(self):
        self.client.force_authenticate(user=self.professor2)
        resp = self.client.delete(f"/api/library/resources/{self.resource.id}/")
        self.assertEqual(resp.status_code, 403)
        self.assertTrue(Resource.objects.filter(pk=self.resource.pk).exists())

    def test_moderation_history_recorded_on_each_decision(self):
        for action in ("approve", "deactivate", "reactivate", "reject"):
            resp = self._moderate(action)
            self.assertEqual(resp.status_code, 200, (action, resp.content))
        history = ModerationHistory.objects.filter(resource=self.resource).order_by("created_at")
        self.assertEqual([h.action for h in history],
                         ["approve", "deactivate", "reactivate", "reject"])
        self.assertTrue(all(h.reviewed_by_id == self.admin.id for h in history))
        self.assertTrue(all(h.reason == "reviewed" for h in history))

    def test_deactivate_hides_and_reactivate_restores(self):
        resp = self._moderate("deactivate")
        self.assertEqual(resp.status_code, 200)
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/?search=Networking")
        self.assertEqual(resp.data["results"], [])
        resp = self._moderate("reactivate")
        self.assertEqual(resp.status_code, 200)
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/?search=Networking")
        self.assertEqual(len(resp.data["results"]), 1)

    def test_reject_then_reactivate_restores_as_approved(self):
        self._moderate("reject")
        self.resource.refresh_from_db()
        self.assertEqual(self.resource.status, "rejected")
        resp = self._moderate("reactivate")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.resource.refresh_from_db()
        self.assertEqual(self.resource.status, "approved")
        self.assertTrue(self.resource.is_active)

    def test_moderation_queue_filters_by_status(self):
        Resource.objects.create(
            title="Pending One", author="A", category="book",
            uploaded_by=self.professor, status="pending")
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get("/api/library/resources/moderation/?status=pending")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["count"], 1)
        self.assertEqual(resp.data["results"][0]["title"], "Pending One")
        resp = self.client.get("/api/library/resources/moderation/?status=approved")
        self.assertEqual(resp.data["count"], 1)

    def test_moderation_queue_requires_admin(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/library/resources/moderation/")
        self.assertEqual(resp.status_code, 403)
