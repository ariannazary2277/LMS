from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from .models import Course, CourseMaterial, CourseMembership

User = get_user_model()


def make_user(username, role):
    return User.objects.create_user(username=username, password="123456", role=role)


class CourseFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.professor = make_user("ostad1", "professor")
        self.professor2 = make_user("ostad2", "professor")
        self.student = make_user("daneshjoo1", "student")
        self.guest = make_user("mehman1", "guest")

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def test_professor_creates_course_student_cannot(self):
        self._auth(self.professor)
        resp = self.client.post("/api/courses/", {"title": "Networks", "description": "x"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self._auth(self.student)
        resp = self.client.post("/api/courses/", {"title": "Hack", "description": "x"}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_student_request_and_approve_flow(self):
        course = Course.objects.create(title="Networks", professor=self.professor)
        self._auth(self.student)
        resp = self.client.post(f"/api/courses/{course.id}/request-access/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        req_id = resp.data["id"]
        # Student still cannot see the course before approval.
        resp = self.client.get(f"/api/courses/{course.id}/")
        self.assertEqual(resp.status_code, 403)
        # Professor approves.
        self._auth(self.professor)
        resp = self.client.post(f"/api/courses/{course.id}/requests/{req_id}/approve/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{course.id}/")
        self.assertEqual(resp.status_code, 200)

    def test_guest_denied_without_grant_then_granted(self):
        course = Course.objects.create(title="Networks", professor=self.professor)
        self._auth(self.guest)
        resp = self.client.get(f"/api/courses/{course.id}/")
        self.assertEqual(resp.status_code, 403)
        self._auth(self.professor)
        resp = self.client.post(f"/api/courses/{course.id}/grant/", {"user_id": self.guest.id}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self._auth(self.guest)
        resp = self.client.get(f"/api/courses/{course.id}/")
        self.assertEqual(resp.status_code, 200)

    def test_non_member_cannot_see_materials(self):
        course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMaterial.objects.create(course=course, title="Notes", status="published", created_by=self.professor)
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{course.id}/materials/")
        self.assertEqual(resp.status_code, 403)
        CourseMembership.objects.create(user=self.student, course=course, status="approved")
        resp = self.client.get(f"/api/courses/{course.id}/materials/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["results"]), 1)

    def test_file_validation(self):
        course = Course.objects.create(title="Networks", professor=self.professor)
        self._auth(self.professor)
        bad = SimpleUploadedFile("evil.exe", b"xxx", content_type="application/octet-stream")
        resp = self.client.post(
            f"/api/courses/{course.id}/materials/",
            {"title": "Bad", "text": "", "status": "published", "file": bad},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        good = SimpleUploadedFile("notes.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        resp = self.client.post(
            f"/api/courses/{course.id}/materials/",
            {"title": "Good", "text": "", "status": "published", "file": good},
            format="multipart",
        )
        self.assertEqual(resp.status_code, 201, resp.content)
        material_id = resp.data["id"]
        resp = self.client.get(f"/api/courses/{course.id}/materials/{material_id}/download/")
        self.assertEqual(resp.status_code, 200)

    def test_delete_deactivates_instead_of_hard_delete(self):
        course = Course.objects.create(title="Networks", professor=self.professor)
        self._auth(self.professor)
        resp = self.client.delete(f"/api/courses/{course.id}/")
        self.assertEqual(resp.status_code, 204)
        course.refresh_from_db()
        self.assertFalse(course.is_active)
        self.assertTrue(Course.objects.filter(pk=course.pk).exists())

    def test_discoverable_lists_courses_without_membership(self):
        course = Course.objects.create(title="Networks", professor=self.professor)
        other = Course.objects.create(title="Databases", professor=self.professor2)
        self._auth(self.student)
        # Neither course is visible in the normal list yet...
        resp = self.client.get("/api/courses/")
        self.assertEqual(resp.data["results"], [])
        # ...but both are discoverable, so access can be requested.
        resp = self.client.get("/api/courses/discoverable/")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual({c["id"] for c in resp.data["results"]}, {course.id, other.id})
        # After approval, the course leaves the discoverable list.
        resp = self.client.post(f"/api/courses/{course.id}/request-access/", {}, format="json")
        req_id = resp.data["id"]
        self._auth(self.professor)
        self.client.post(f"/api/courses/{course.id}/requests/{req_id}/approve/", {}, format="json")
        self._auth(self.student)
        resp = self.client.get("/api/courses/discoverable/")
        self.assertEqual({c["id"] for c in resp.data["results"]}, {other.id})
