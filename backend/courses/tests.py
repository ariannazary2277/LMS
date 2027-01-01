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


# ---------------------------------------------------------------------------
# New coverage (2026-12-30): UC-09..UC-19 gaps (see docs/TESTING.md).
# ---------------------------------------------------------------------------
from exams.models import Notification


class CourseDetailUpdateDeleteTests(TestCase):
    """UC-09..UC-13: course detail, update and delete/deactivate."""

    def setUp(self):
        self.client = APIClient()
        self.professor = make_user("ostad1", "professor")
        self.professor2 = make_user("ostad2", "professor")
        self.student = make_user("daneshjoo1", "student")
        self.admin = make_user("admin", "admin")
        self.admin.is_staff = True
        self.admin.save()
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def test_detail_owner_member_and_admin_can_view(self):
        for user in (self.professor, self.student, self.admin):
            self._auth(user)
            resp = self.client.get(f"/api/courses/{self.course.id}/")
            self.assertEqual(resp.status_code, 200, (user.username, resp.content))

    def test_detail_non_member_and_other_professor_forbidden(self):
        outsider = make_user("outsider", "student")
        for user in (outsider, self.professor2):
            self._auth(user)
            resp = self.client.get(f"/api/courses/{self.course.id}/")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))

    def test_detail_missing_course_is_404(self):
        self._auth(self.professor)
        self.assertEqual(self.client.get("/api/courses/9999/").status_code, 404)

    def test_detail_inactive_course_hidden_from_member(self):
        # A deactivated course disappears from lists; the direct URL must
        # not keep working for members either (404, as if it were gone).
        # The owner professor and the admin keep read access so the
        # course can be inspected / reactivated.
        self.course.is_active = False
        self.course.save(update_fields=["is_active"])
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/")
        self.assertEqual(resp.status_code, 404, resp.content)
        for user in (self.professor, self.admin):
            self._auth(user)
            resp = self.client.get(f"/api/courses/{self.course.id}/")
            self.assertEqual(resp.status_code, 200, (user.username, resp.content))

    def test_materials_of_inactive_course_forbidden_for_member(self):
        CourseMaterial.objects.create(
            course=self.course, title="Notes", status="published",
            created_by=self.professor)
        self.course.is_active = False
        self.course.save(update_fields=["is_active"])
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/")
        self.assertEqual(resp.status_code, 403, resp.content)

    def test_update_by_owner_only(self):
        self._auth(self.professor)
        resp = self.client.patch(
            f"/api/courses/{self.course.id}/", {"title": "Networks 2"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.course.refresh_from_db()
        self.assertEqual(self.course.title, "Networks 2")
        for user in (self.professor2, self.student, self.admin):
            self._auth(user)
            resp = self.client.patch(
                f"/api/courses/{self.course.id}/", {"title": "Hijacked"}, format="json")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))
        self.course.refresh_from_db()
        self.assertEqual(self.course.title, "Networks 2")

    def test_create_with_empty_title_rejected(self):
        self._auth(self.professor)
        resp = self.client.post("/api/courses/", {"title": "", "description": "x"}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_delete_by_owner_deactivates_and_hides(self):
        self._auth(self.professor)
        resp = self.client.delete(f"/api/courses/{self.course.id}/")
        self.assertEqual(resp.status_code, 204, resp.content)
        self.course.refresh_from_db()
        self.assertFalse(self.course.is_active)
        # Gone from the student's list and from discoverable.
        self._auth(self.student)
        resp = self.client.get("/api/courses/")
        self.assertEqual(resp.data["results"], [])
        resp = self.client.get("/api/courses/discoverable/")
        self.assertEqual(resp.data["results"], [])

    def test_delete_by_other_professor_or_student_forbidden(self):
        for user in (self.professor2, self.student):
            self._auth(user)
            resp = self.client.delete(f"/api/courses/{self.course.id}/")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))
        self.course.refresh_from_db()
        self.assertTrue(self.course.is_active)

    def test_admin_set_active_deactivates_and_reactivates(self):
        self._auth(self.admin)
        resp = self.client.post(
            f"/api/admin/courses/{self.course.id}/set-active/",
            {"is_active": False}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self._auth(self.student)
        self.assertEqual(self.client.get("/api/courses/").data["results"], [])
        self._auth(self.admin)
        resp = self.client.post(
            f"/api/admin/courses/{self.course.id}/set-active/",
            {"is_active": True}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self._auth(self.student)
        self.assertEqual(len(self.client.get("/api/courses/").data["results"]), 1)

    def test_admin_cannot_use_course_delete_endpoint(self):
        # Course DELETE is the owner's soft-delete; admins use
        # /api/admin/courses/{id}/set-active/ instead.
        self._auth(self.admin)
        resp = self.client.delete(f"/api/courses/{self.course.id}/")
        self.assertEqual(resp.status_code, 403, resp.content)


class MembershipEdgeTests(TestCase):
    """UC-14..UC-17: duplicate/rejected requests, second decisions, grant."""

    def setUp(self):
        self.client = APIClient()
        self.professor = make_user("ostad1", "professor")
        self.professor2 = make_user("ostad2", "professor")
        self.student = make_user("daneshjoo1", "student")
        self.guest = make_user("mehman1", "guest")
        self.course = Course.objects.create(title="Networks", professor=self.professor)

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def _request(self, user=None):
        self._auth(user or self.student)
        return self.client.post(f"/api/courses/{self.course.id}/request-access/", {}, format="json")

    def test_duplicate_pending_request_rejected(self):
        self.assertEqual(self._request().status_code, 201)
        resp = self._request()
        self.assertEqual(resp.status_code, 400, resp.content)
        self.assertEqual(CourseMembership.objects.filter(course=self.course).count(), 1)

    def test_duplicate_request_after_approval_rejected(self):
        req_id = self._request().data["id"]
        self._auth(self.professor)
        self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/approve/", {}, format="json")
        resp = self._request()
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_request_after_reject_reopens_as_pending(self):
        # What the code actually does: a rejected student may request again
        # and the same membership row goes back to pending.
        req_id = self._request().data["id"]
        self._auth(self.professor)
        resp = self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/reject/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self._request()
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["status"], "pending")

    def test_request_on_inactive_course_rejected(self):
        self.course.is_active = False
        self.course.save(update_fields=["is_active"])
        resp = self._request()
        self.assertEqual(resp.status_code, 400, resp.content)
        self.assertEqual(CourseMembership.objects.filter(course=self.course).count(), 0)

    def test_approve_then_second_decision_rejected(self):
        req_id = self._request().data["id"]
        self._auth(self.professor)
        resp = self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/approve/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        for action in ("approve", "reject"):
            resp = self.client.post(
                f"/api/courses/{self.course.id}/requests/{req_id}/{action}/", {}, format="json")
            self.assertEqual(resp.status_code, 400, (action, resp.content))

    def test_reject_then_second_decision_rejected(self):
        req_id = self._request().data["id"]
        self._auth(self.professor)
        self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/reject/", {}, format="json")
        resp = self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/approve/", {}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_reject_flow_student_still_cannot_see_course(self):
        req_id = self._request().data["id"]
        self._auth(self.professor)
        self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/reject/", {}, format="json")
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/")
        self.assertEqual(resp.status_code, 403)

    def test_reject_notifies_student_with_reason(self):
        req_id = self._request().data["id"]
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/requests/{req_id}/reject/",
            {"reason": "Course is full"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        notification = Notification.objects.get(
            user=self.student, title="درخواست دسترسی رد شد")
        self.assertIn(self.course.title, notification.message)
        self.assertIn("Course is full", notification.message)
        self.assertEqual(notification.link, f"/courses/{self.course.id}")

    def test_approve_still_notifies_student(self):
        req_id = self._request().data["id"]
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/requests/{req_id}/approve/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertTrue(Notification.objects.filter(
            user=self.student, title="درخواست دسترسی تایید شد").exists())

    def test_decisions_by_non_owner_or_student_forbidden(self):
        req_id = self._request().data["id"]
        for user in (self.professor2, self.student):
            self._auth(user)
            resp = self.client.post(
                f"/api/courses/{self.course.id}/requests/{req_id}/approve/", {}, format="json")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))

    def test_list_requests_owner_only(self):
        self._request()
        self._auth(self.professor)
        resp = self.client.get(f"/api/courses/{self.course.id}/requests/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["results"]), 1)
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/requests/")
        self.assertEqual(resp.status_code, 403)

    def test_grant_creates_approved_membership(self):
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/grant/", {"user_id": self.guest.id}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.data["status"], "approved")
        self._auth(self.guest)
        resp = self.client.get(f"/api/courses/{self.course.id}/")
        self.assertEqual(resp.status_code, 200)
        # The granted guest is notified.
        self.assertTrue(Notification.objects.filter(user=self.guest).exists())

    def test_grant_nonexistent_user_is_404(self):
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/grant/", {"user_id": 9999}, format="json")
        self.assertEqual(resp.status_code, 404)

    def test_grant_missing_user_id_is_400(self):
        self._auth(self.professor)
        resp = self.client.post(f"/api/courses/{self.course.id}/grant/", {}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_grant_by_non_owner_or_student_forbidden(self):
        for user in (self.professor2, self.student):
            self._auth(user)
            resp = self.client.post(
                f"/api/courses/{self.course.id}/grant/", {"user_id": self.guest.id}, format="json")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))


class MaterialEdgeTests(TestCase):
    """UC-18/UC-19: drafts, attachments on update, download permissions."""

    def setUp(self):
        self.client = APIClient()
        self.professor = make_user("ostad1", "professor")
        self.professor2 = make_user("ostad2", "professor")
        self.student = make_user("daneshjoo1", "student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def _create_material(self, status="published", with_file=False):
        self._auth(self.professor)
        data = {"title": "Notes", "text": "hello", "status": status}
        if with_file:
            data["file"] = SimpleUploadedFile("notes.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        return self.client.post(
            f"/api/courses/{self.course.id}/materials/", data, format="multipart")

    def test_draft_hidden_from_student_visible_to_professor(self):
        resp = self._create_material(status="draft")
        self.assertEqual(resp.status_code, 201, resp.content)
        material_id = resp.data["id"]
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/")
        self.assertEqual(resp.data["results"], [])
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/{material_id}/")
        self.assertEqual(resp.status_code, 403)
        self._auth(self.professor)
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/")
        self.assertEqual(len(resp.data["results"]), 1)
        self.assertEqual(resp.data["results"][0]["status"], "draft")

    def test_draft_download_denied_to_student(self):
        resp = self._create_material(status="draft", with_file=True)
        material_id = resp.data["id"]
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/{material_id}/download/")
        self.assertEqual(resp.status_code, 403)

    def test_download_by_non_member_forbidden(self):
        resp = self._create_material(with_file=True)
        material_id = resp.data["id"]
        outsider = make_user("outsider", "student")
        self._auth(outsider)
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/{material_id}/download/")
        self.assertEqual(resp.status_code, 403)

    def test_download_without_file_is_404(self):
        resp = self._create_material(with_file=False)
        material_id = resp.data["id"]
        self._auth(self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/materials/{material_id}/download/")
        self.assertEqual(resp.status_code, 404)

    def test_update_with_file_creates_attachment(self):
        resp = self._create_material(with_file=True)
        material_id = resp.data["id"]
        material = CourseMaterial.objects.get(pk=material_id)
        self.assertEqual(material.attachments.count(), 1)
        self._auth(self.professor)
        new_file = SimpleUploadedFile("v2.pdf", b"%PDF-1.4 v2", content_type="application/pdf")
        resp = self.client.patch(
            f"/api/courses/{self.course.id}/materials/{material_id}/",
            {"title": "Notes v2", "file": new_file}, format="multipart")
        self.assertEqual(resp.status_code, 200, resp.content)
        material.refresh_from_db()
        self.assertEqual(material.attachments.count(), 2)
        latest = material.attachments.order_by("-uploaded_at").first()
        self.assertEqual(latest.original_name, "v2.pdf")

    def test_update_and_delete_by_non_owner_forbidden(self):
        resp = self._create_material()
        material_id = resp.data["id"]
        for user in (self.professor2, self.student):
            self._auth(user)
            resp = self.client.patch(
                f"/api/courses/{self.course.id}/materials/{material_id}/",
                {"title": "Hijacked"}, format="multipart")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))
            resp = self.client.delete(f"/api/courses/{self.course.id}/materials/{material_id}/")
            self.assertEqual(resp.status_code, 403, (user.username, resp.content))

    def test_delete_by_owner_removes_material(self):
        resp = self._create_material()
        material_id = resp.data["id"]
        self._auth(self.professor)
        resp = self.client.delete(f"/api/courses/{self.course.id}/materials/{material_id}/")
        self.assertEqual(resp.status_code, 204, resp.content)
        self.assertFalse(CourseMaterial.objects.filter(pk=material_id).exists())

    def test_create_by_student_forbidden(self):
        self._auth(self.student)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "X", "text": "", "status": "published"}, format="multipart")
        self.assertEqual(resp.status_code, 403)

    def test_create_with_empty_title_rejected(self):
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "", "text": "", "status": "published"}, format="multipart")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_oversize_file_rejected(self):
        self._auth(self.professor)
        big = SimpleUploadedFile("big.pdf", b"x" * (20 * 1024 * 1024 + 1), content_type="application/pdf")
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "Big", "text": "", "status": "published", "file": big},
            format="multipart")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_material_publish_notifies_approved_members(self):
        self._create_material(status="published")
        self.assertTrue(
            Notification.objects.filter(user=self.student).exists())


class AdminCourseAccessTests(TestCase):
    """Admins see all courses and can delete materials, without requesting."""

    def setUp(self):
        self.client = APIClient()
        self.professor = make_user("ostad1", "professor")
        self.professor2 = make_user("ostad2", "professor")
        self.student = make_user("daneshjoo1", "student")
        self.admin = make_user("admin", "admin")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        self.other_course = Course.objects.create(title="Software", professor=self.professor2)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def _create_material(self):
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "Notes", "text": "hello", "status": "published"}, format="multipart")
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.data["id"]

    def test_admin_list_returns_all_active_courses(self):
        self._auth(self.admin)
        resp = self.client.get("/api/courses/")
        self.assertEqual(resp.status_code, 200)
        titles = [c["title"] for c in resp.data["results"]]
        self.assertIn("Networks", titles)
        self.assertIn("Software", titles)
        # A student only sees the course they are a member of.
        self._auth(self.student)
        resp = self.client.get("/api/courses/")
        self.assertEqual([c["title"] for c in resp.data["results"]], ["Networks"])

    def test_admin_discoverable_is_empty(self):
        self._auth(self.admin)
        resp = self.client.get("/api/courses/discoverable/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["results"], [])

    def test_admin_request_access_returns_400(self):
        self._auth(self.admin)
        resp = self.client.post(f"/api/courses/{self.other_course.id}/request-access/")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("مدیر سامانه به همه دوره‌ها دسترسی دارد", resp.data["detail"])

    def test_admin_can_delete_and_update_material(self):
        material_id = self._create_material()
        self._auth(self.admin)
        resp = self.client.patch(
            f"/api/courses/{self.course.id}/materials/{material_id}/",
            {"title": "Notes (admin edit)"}, format="multipart")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.delete(f"/api/courses/{self.course.id}/materials/{material_id}/")
        self.assertEqual(resp.status_code, 204, resp.content)
        self.assertFalse(CourseMaterial.objects.filter(pk=material_id).exists())

    def test_admin_can_delete_draft_material(self):
        self._auth(self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "Draft", "text": "", "status": "draft"}, format="multipart")
        material_id = resp.data["id"]
        self._auth(self.admin)
        resp = self.client.delete(f"/api/courses/{self.course.id}/materials/{material_id}/")
        self.assertEqual(resp.status_code, 204, resp.content)
        self.assertFalse(CourseMaterial.objects.filter(pk=material_id).exists())

    def test_admin_cannot_create_material(self):
        self._auth(self.admin)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "X", "text": "", "status": "published"}, format="multipart")
        self.assertEqual(resp.status_code, 403)

    def test_student_cannot_delete_material(self):
        material_id = self._create_material()
        self._auth(self.student)
        resp = self.client.delete(f"/api/courses/{self.course.id}/materials/{material_id}/")
        self.assertEqual(resp.status_code, 403)
        self.assertTrue(CourseMaterial.objects.filter(pk=material_id).exists())
