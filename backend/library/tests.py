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
