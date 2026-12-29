from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from courses.models import Course, CourseMembership
from .models import Exam, Question

User = get_user_model()


class ExamFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.outsider = User.objects.create_user(username="outsider", password="123456", role="student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")
        self.exam = Exam.objects.create(
            course=self.course, title="Midterm", is_published=True,
            time_limit_minutes=60, created_by=self.professor,
        )
        self.q_mcq1 = Question.objects.create(
            exam=self.exam, text="Q1", qtype="mcq",
            options=["a", "b", "c"], correct_option=1, points=2,
        )
        self.q_mcq2 = Question.objects.create(
            exam=self.exam, text="Q2", qtype="mcq",
            options=["a", "b"], correct_option=0, points=3,
        )
        self.q_desc = Question.objects.create(
            exam=self.exam, text="Explain", qtype="descriptive", points=5,
        )

    def test_full_exam_flow(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(len(resp.data["questions"]), 3)
        # Correct MCQ + wrong MCQ + descriptive.
        for qid, payload in [
            (self.q_mcq1.id, {"selected_option": 1}),
            (self.q_mcq2.id, {"selected_option": 1}),
            (self.q_desc.id, {"text": "Because..."}),
        ]:
            resp = self.client.post(
                f"/api/exams/{self.exam.id}/answer/",
                {"question_id": qid, **payload}, format="json",
            )
            self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        # Descriptive present -> waiting_grading, no total yet.
        self.assertEqual(resp.data["status"], "waiting_grading")
        self.assertIsNone(resp.data["total_score"])
        # Result visible while waiting (show_result=True).
        resp = self.client.get(f"/api/exams/{self.exam.id}/result/")
        self.assertEqual(resp.status_code, 200)

        # Professor grades the descriptive answer (4/5).
        self.client.force_authenticate(user=self.professor)
        resp = self.client.get(f"/api/exams/{self.exam.id}/attempts/")
        self.assertEqual(resp.status_code, 200)
        attempt_id = resp.data["results"][0]["id"]
        desc_answer_id = next(
            a["id"] for a in resp.data["results"][0]["answers"]
            if a["question"]["id"] == self.q_desc.id
        )
        resp = self.client.post(
            f"/api/exams/attempts/{attempt_id}/grade/",
            {"answers": [{"answer_id": desc_answer_id, "score": 4}]}, format="json",
        )
        self.assertEqual(resp.status_code, 200, resp.content)
        # Total = 2 (correct MCQ) + 0 (wrong MCQ) + 4 = 6.
        self.assertEqual(resp.data["total_score"], 6)
        self.assertEqual(resp.data["status"], "graded")
        # Student sees the graded result.
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f"/api/exams/{self.exam.id}/result/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["total_score"], 6)

    def test_second_attempt_rejected(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        resp = self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_non_member_start_rejected(self):
        self.client.force_authenticate(user=self.outsider)
        resp = self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_professor_creates_exam_under_course(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {"title": "Final", "description": "", "is_published": False,
             "questions": [{"text": "Q?", "qtype": "mcq", "options": ["x", "y"], "correct_option": 0, "points": 1}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 201, resp.content)

    def test_notifications_list_and_read(self):
        from .models import Notification
        n = Notification.objects.create(user=self.student, title="Hi", message="hello")
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/notifications/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["results"]), 1)
        resp = self.client.post(f"/api/notifications/{n.id}/read/", {}, format="json")
        self.assertEqual(resp.status_code, 200)
        n.refresh_from_db()
        self.assertTrue(n.is_read)
