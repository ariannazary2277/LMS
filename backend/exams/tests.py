from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from courses.models import Course, CourseMembership
from .models import Exam, ExamAttempt, Notification, PushSubscription, Question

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

    def test_student_cannot_see_correct_option(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f"/api/exams/{self.exam.id}/")
        self.assertEqual(resp.status_code, 200, resp.content)
        for q in resp.data["questions"]:
            self.assertNotIn("correct_option", q)
        # The professor of the course still sees the answers.
        self.client.force_authenticate(user=self.professor)
        resp = self.client.get(f"/api/exams/{self.exam.id}/")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertIn("correct_option", resp.data["questions"][0])

    def test_invalid_questions_rejected(self):
        self.client.force_authenticate(user=self.professor)
        base = {"title": "Bad", "description": "", "is_published": False}
        # MCQ without options.
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {**base, "questions": [{"text": "Q?", "qtype": "mcq", "correct_option": 0, "points": 1}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        # MCQ with an out-of-range correct option.
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {**base, "questions": [{"text": "Q?", "qtype": "mcq", "options": ["a", "b"], "correct_option": 5, "points": 1}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        # Descriptive question must not carry a correct option.
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {**base, "questions": [{"text": "Q?", "qtype": "descriptive", "correct_option": 0, "points": 1}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_update_questions_blocked_after_start(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.client.force_authenticate(user=self.professor)
        resp = self.client.patch(
            f"/api/exams/{self.exam.id}/",
            {"questions": [{"text": "New?", "qtype": "mcq", "options": ["a", "b"], "correct_option": 0, "points": 1}]},
            format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        # The original questions (and the student's attempt) are untouched.
        self.assertEqual(Question.objects.filter(exam=self.exam).count(), 3)

    def test_grade_score_validation(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.client.post(
            f"/api/exams/{self.exam.id}/answer/",
            {"question_id": self.q_desc.id, "text": "Because..."}, format="json",
        )
        self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        self.client.force_authenticate(user=self.professor)
        attempt_id = ExamAttempt.objects.get(exam=self.exam, student=self.student).id
        desc_answer_id = ExamAttempt.objects.get(pk=attempt_id).answers.get(question=self.q_desc).id
        # Score above the question's points is rejected...
        resp = self.client.post(
            f"/api/exams/attempts/{attempt_id}/grade/",
            {"answers": [{"answer_id": desc_answer_id, "score": 99}]}, format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        # ...and so is a non-numeric score.
        resp = self.client.post(
            f"/api/exams/attempts/{attempt_id}/grade/",
            {"answers": [{"answer_id": desc_answer_id, "score": "lots"}]}, format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_exam_availability_window(self):
        now = timezone.now()
        future_exam = Exam.objects.create(
            course=self.course, title="Future", is_published=True,
            available_from=now + timedelta(hours=1), created_by=self.professor,
        )
        past_exam = Exam.objects.create(
            course=self.course, title="Past", is_published=True,
            available_to=now - timedelta(hours=1), created_by=self.professor,
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/exams/{future_exam.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)
        resp = self.client.post(f"/api/exams/{past_exam.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_answer_after_deadline_auto_submits(self):
        timed = Exam.objects.create(
            course=self.course, title="Timed", is_published=True,
            time_limit_minutes=0, created_by=self.professor,
        )
        Question.objects.create(
            exam=timed, text="Q?", qtype="mcq",
            options=["a", "b"], correct_option=0, points=2,
        )
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/exams/{timed.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        # The (zero-minute) limit is already past: answering is refused
        # and the attempt is auto-submitted instead of staying stuck.
        resp = self.client.post(
            f"/api/exams/{timed.id}/answer/",
            {"question_id": timed.questions.first().id, "selected_option": 0}, format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)
        attempt = ExamAttempt.objects.get(exam=timed, student=self.student)
        self.assertEqual(attempt.status, "graded")
        self.assertIsNotNone(attempt.submitted_at)

    def test_answer_option_out_of_range_rejected(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        resp = self.client.post(
            f"/api/exams/{self.exam.id}/answer/",
            {"question_id": self.q_mcq1.id, "selected_option": 99}, format="json",
        )
        self.assertEqual(resp.status_code, 400, resp.content)


# ---------------------------------------------------------------------------
# New coverage (2026-12-30): UC-23..UC-26 gaps + proposal 5.1-5.3 end-to-end
# (see docs/TESTING.md).
# ---------------------------------------------------------------------------
from exams.models import Notification


def _mcq_exam(professor, course, title="Quiz", published=True, **extra):
    exam = Exam.objects.create(
        course=course, title=title, is_published=published,
        created_by=professor, **extra)
    q1 = Question.objects.create(
        exam=exam, text="Q1", qtype="mcq", options=["a", "b"], correct_option=0, points=2)
    q2 = Question.objects.create(
        exam=exam, text="Q2", qtype="mcq", options=["a", "b", "c"], correct_option=2, points=3)
    return exam, q1, q2


class ExamCreateEdgeTests(TestCase):
    """UC-23: who may create an exam, unpublished exams, exam list."""

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.professor2 = User.objects.create_user(username="ostad2", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")
        self.published, _, _ = _mcq_exam(self.professor, self.course, title="Published")
        self.draft, _, _ = _mcq_exam(self.professor, self.course, title="Draft", published=False)

    def _create_payload(self):
        return {"title": "Final", "description": "", "is_published": False,
                "questions": [{"text": "Q?", "qtype": "mcq", "options": ["x", "y"],
                               "correct_option": 0, "points": 1}]}

    def test_create_by_student_forbidden(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/", self._create_payload(), format="json")
        self.assertEqual(resp.status_code, 403)

    def test_create_by_non_owner_professor_forbidden(self):
        self.client.force_authenticate(user=self.professor2)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/", self._create_payload(), format="json")
        self.assertEqual(resp.status_code, 403)

    def test_unpublished_exam_start_rejected_for_student(self):
        # get_object only lets students touch published exams, so the
        # unpublished start is refused with 403 (not a 400 from start()).
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/exams/{self.draft.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 403)

    def test_exam_list_for_course_is_role_filtered(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.get(f"/api/courses/{self.course.id}/exams/")
        self.assertEqual({e["title"] for e in resp.data["results"]}, {"Published", "Draft"})
        self.client.force_authenticate(user=self.student)
        resp = self.client.get(f"/api/courses/{self.course.id}/exams/")
        self.assertEqual([e["title"] for e in resp.data["results"]], ["Published"])
        outsider = User.objects.create_user(username="outsider", password="123456", role="student")
        self.client.force_authenticate(user=outsider)
        resp = self.client.get(f"/api/courses/{self.course.id}/exams/")
        self.assertEqual(resp.status_code, 403)

    def test_availability_window_must_be_valid(self):
        self.client.force_authenticate(user=self.professor)
        now = timezone.now()
        payload = self._create_payload()
        payload["available_from"] = (now + timedelta(hours=2)).isoformat()
        payload["available_to"] = (now + timedelta(hours=1)).isoformat()
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/", payload, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_start_inside_availability_window_succeeds(self):
        now = timezone.now()
        windowed, _, _ = _mcq_exam(
            self.professor, self.course, title="Windowed",
            available_from=now - timedelta(hours=1), available_to=now + timedelta(hours=1))
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/exams/{windowed.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)


class ExamTakeEdgeTests(TestCase):
    """UC-24: answering / submitting / results without a started attempt."""

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")
        self.exam, self.q1, self.q2 = _mcq_exam(self.professor, self.course)
        self.desc_exam = Exam.objects.create(
            course=self.course, title="Essay", is_published=True, created_by=self.professor)
        self.q_desc = Question.objects.create(
            exam=self.desc_exam, text="Explain", qtype="descriptive", points=5)

    def _start(self, exam=None):
        self.client.force_authenticate(user=self.student)
        return self.client.post(f"/api/exams/{(exam or self.exam).id}/start/", {}, format="json")

    def test_answer_before_start_is_404(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(
            f"/api/exams/{self.exam.id}/answer/",
            {"question_id": self.q1.id, "selected_option": 0}, format="json")
        self.assertEqual(resp.status_code, 404)

    def test_submit_before_start_is_404(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 404)

    def test_submit_twice_rejected(self):
        self._start()
        resp = self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_answer_after_submit_rejected(self):
        self._start()
        self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        resp = self.client.post(
            f"/api/exams/{self.exam.id}/answer/",
            {"question_id": self.q1.id, "selected_option": 0}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_result_before_submit_forbidden(self):
        self._start()
        resp = self.client.get(f"/api/exams/{self.exam.id}/result/")
        self.assertEqual(resp.status_code, 403)

    def test_result_hidden_when_show_result_false(self):
        hidden, hq1, hq2 = _mcq_exam(
            self.professor, self.course, title="Hidden", show_result=False)
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{hidden.id}/start/", {}, format="json")
        self.client.post(
            f"/api/exams/{hidden.id}/answer/",
            {"question_id": hq1.id, "selected_option": 0}, format="json")
        self.client.post(
            f"/api/exams/{hidden.id}/answer/",
            {"question_id": hq2.id, "selected_option": 2}, format="json")
        resp = self.client.post(f"/api/exams/{hidden.id}/submit/", {}, format="json")
        self.assertEqual(resp.data["status"], "graded")
        resp = self.client.get(f"/api/exams/{hidden.id}/result/")
        self.assertEqual(resp.status_code, 403)

    def test_mcq_only_exam_auto_graded_with_correct_total(self):
        self._start()
        for qid, option in ((self.q1.id, 0), (self.q2.id, 1)):  # one right, one wrong
            resp = self.client.post(
                f"/api/exams/{self.exam.id}/answer/",
                {"question_id": qid, "selected_option": option}, format="json")
            self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["status"], "graded")
        self.assertEqual(resp.data["total_score"], 2)  # 2 + 0

    def test_descriptive_only_exam_waits_for_grading(self):
        self._start(self.desc_exam)
        resp = self.client.post(
            f"/api/exams/{self.desc_exam.id}/answer/",
            {"question_id": self.q_desc.id, "text": "Because..."}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(f"/api/exams/{self.desc_exam.id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["status"], "waiting_grading")
        self.assertIsNone(resp.data["total_score"])

    def test_start_after_submit_rejected(self):
        self._start()
        self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        resp = self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_answer_with_invalid_question_is_404(self):
        self._start()
        resp = self.client.post(
            f"/api/exams/{self.exam.id}/answer/",
            {"question_id": 9999, "selected_option": 0}, format="json")
        self.assertEqual(resp.status_code, 404)


class ExamGradeEdgeTests(TestCase):
    """UC-25: grading permissions, missing attempts, re-grading."""

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.professor2 = User.objects.create_user(username="ostad2", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")
        self.exam, self.q1, self.q2 = _mcq_exam(self.professor, self.course)
        self.desc_exam = Exam.objects.create(
            course=self.course, title="Essay", is_published=True, created_by=self.professor)
        self.q_desc = Question.objects.create(
            exam=self.desc_exam, text="Explain", qtype="descriptive", points=5)
        # Student submits the descriptive exam (waiting_grading).
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.desc_exam.id}/start/", {}, format="json")
        self.client.post(
            f"/api/exams/{self.desc_exam.id}/answer/",
            {"question_id": self.q_desc.id, "text": "Because..."}, format="json")
        self.client.post(f"/api/exams/{self.desc_exam.id}/submit/", {}, format="json")
        self.attempt = ExamAttempt.objects.get(exam=self.desc_exam, student=self.student)
        self.desc_answer_id = self.attempt.answers.get(question=self.q_desc).id

    def _grade(self, user, attempt_id, answers):
        self.client.force_authenticate(user=user)
        return self.client.post(
            f"/api/exams/attempts/{attempt_id}/grade/",
            {"answers": answers}, format="json")

    def test_grade_by_student_forbidden(self):
        resp = self._grade(self.student, self.attempt.id,
                           [{"answer_id": self.desc_answer_id, "score": 5}])
        self.assertEqual(resp.status_code, 403)

    def test_grade_by_non_owner_professor_forbidden(self):
        resp = self._grade(self.professor2, self.attempt.id,
                           [{"answer_id": self.desc_answer_id, "score": 5}])
        self.assertEqual(resp.status_code, 403)

    def test_grade_nonexistent_attempt_is_404(self):
        resp = self._grade(self.professor, 9999,
                           [{"answer_id": self.desc_answer_id, "score": 5}])
        self.assertEqual(resp.status_code, 404)

    def test_grade_in_progress_attempt_rejected(self):
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        attempt = ExamAttempt.objects.get(exam=self.exam, student=self.student)
        resp = self._grade(self.professor, attempt.id, [])
        self.assertEqual(resp.status_code, 400, resp.content)

    def test_grade_answer_from_another_attempt_is_404(self):
        # Start + submit the MCQ exam, then try to grade its attempt with
        # the descriptive exam's answer id.
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{self.exam.id}/start/", {}, format="json")
        self.client.post(f"/api/exams/{self.exam.id}/submit/", {}, format="json")
        other = ExamAttempt.objects.get(exam=self.exam, student=self.student)
        resp = self._grade(self.professor, other.id,
                           [{"answer_id": self.desc_answer_id, "score": 5}])
        self.assertEqual(resp.status_code, 404)

    def test_regrading_an_already_graded_attempt_updates_total(self):
        # What the code actually does: grading a graded attempt is allowed
        # and replaces the total (no "already graded" rejection).
        resp = self._grade(self.professor, self.attempt.id,
                           [{"answer_id": self.desc_answer_id, "score": 3}])
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["total_score"], 3)
        resp = self._grade(self.professor, self.attempt.id,
                           [{"answer_id": self.desc_answer_id, "score": 5}])
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["total_score"], 5)
        self.assertEqual(resp.data["status"], "graded")

    def test_grading_notifies_the_student(self):
        self._grade(self.professor, self.attempt.id,
                    [{"answer_id": self.desc_answer_id, "score": 4}])
        notification = Notification.objects.get(user=self.student, title__icontains="نتیجه")
        # The link must be a real frontend route: /exams/{id}/result does
        # not exist, and re-visiting /exams/{id}/take shows only the
        # pre-start screen, so the notification goes to the exams list.
        self.assertEqual(notification.link, "/exams")


class NotificationEdgeTests(TestCase):
    """UC-26: notifications are per-user, idempotent reads, creation."""

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="123456", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="123456", role="student")
        self.other = User.objects.create_user(username="other", password="123456", role="student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")
        self.mine = Notification.objects.create(user=self.student, title="Mine", message="hi")
        self.theirs = Notification.objects.create(user=self.other, title="Theirs", message="hi")

    def test_list_shows_only_own_notifications(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/notifications/")
        self.assertEqual([n["title"] for n in resp.data["results"]], ["Mine"])

    def test_reading_another_users_notification_is_404(self):
        # The queryset is scoped to the requester, so another user's
        # notification is simply not found (404, not 403).
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(f"/api/notifications/{self.theirs.id}/read/", {}, format="json")
        self.assertEqual(resp.status_code, 404)
        self.theirs.refresh_from_db()
        self.assertFalse(self.theirs.is_read)

    def test_mark_read_twice_is_idempotent(self):
        self.client.force_authenticate(user=self.student)
        for _ in range(2):
            resp = self.client.post(f"/api/notifications/{self.mine.id}/read/", {}, format="json")
            self.assertEqual(resp.status_code, 200, resp.content)
            self.assertTrue(resp.data["is_read"])
        self.mine.refresh_from_db()
        self.assertTrue(self.mine.is_read)

    def test_unread_and_read_flags_in_list(self):
        Notification.objects.create(user=self.student, title="Second", message="hi")
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/notifications/{self.mine.id}/read/", {}, format="json")
        resp = self.client.get("/api/notifications/")
        by_title = {n["title"]: n["is_read"] for n in resp.data["results"]}
        self.assertEqual(by_title, {"Mine": True, "Second": False})

    def test_material_publish_notifies_members(self):
        from courses.models import CourseMaterial
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "New notes", "text": "", "status": "published"}, format="multipart")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertTrue(Notification.objects.filter(
            user=self.student, title__icontains="محتوای").exists())

    def test_published_exam_creation_notifies_members(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {"title": "Quiz", "description": "", "is_published": True,
             "questions": [{"text": "Q?", "qtype": "mcq", "options": ["x", "y"],
                            "correct_option": 0, "points": 1}]},
            format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertTrue(Notification.objects.filter(
            user=self.student, title__icontains="آزمون").exists())

    def _create_exam(self, is_published):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {"title": "Quiz", "description": "", "is_published": is_published,
             "questions": [{"text": "Q?", "qtype": "mcq", "options": ["x", "y"],
                            "correct_option": 0, "points": 1}]},
            format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.data["id"]

    def _exam_notifications(self):
        return Notification.objects.filter(user=self.student, title="آزمون جدید")

    def test_publishing_exam_via_update_notifies_members(self):
        exam_id = self._create_exam(is_published=False)
        self.assertEqual(self._exam_notifications().count(), 0)
        resp = self.client.patch(
            f"/api/exams/{exam_id}/", {"is_published": True}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        notification = self._exam_notifications().get()
        self.assertIn("Quiz", notification.message)
        self.assertEqual(
            notification.link, f"/exams/{exam_id}/take")

    def test_editing_published_exam_does_not_notify_again(self):
        exam_id = self._create_exam(is_published=True)
        self.assertEqual(self._exam_notifications().count(), 1)
        resp = self.client.patch(
            f"/api/exams/{exam_id}/",
            {"title": "Quiz v2", "is_published": True}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(self._exam_notifications().count(), 1)

    def test_unpublishing_exam_does_not_notify(self):
        exam_id = self._create_exam(is_published=True)
        self.assertEqual(self._exam_notifications().count(), 1)
        resp = self.client.patch(
            f"/api/exams/{exam_id}/", {"is_published": False}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(self._exam_notifications().count(), 1)

    def test_membership_approval_notifies_student(self):
        student2 = User.objects.create_user(username="s2", password="123456", role="student")
        self.client.force_authenticate(user=student2)
        resp = self.client.post(f"/api/courses/{self.course.id}/request-access/", {}, format="json")
        req_id = resp.data["id"]
        self.client.force_authenticate(user=self.professor)
        self.client.post(f"/api/courses/{self.course.id}/requests/{req_id}/approve/", {}, format="json")
        self.assertTrue(Notification.objects.filter(
            user=student2, title__icontains="تایید").exists())


class EndToEndTests(TestCase):
    """Proposal 5.1-5.3 + the exam sequence diagram, end to end over the API:
    register -> login -> professor creates course + material + exam ->
    student requests -> professor approves -> student reads material and
    takes the exam -> professor grades -> student sees the score and is
    notified. Also: a student may not start before membership."""

    def setUp(self):
        from django.core.cache import cache
        cache.clear()
        self.client = APIClient()

    def _register(self, username, role):
        resp = self.client.post(
            "/api/auth/register/",
            {"username": username, "password": "Str0ng!Passw0rd",
             "full_name": username, "email": f"{username}@example.com", "role": role},
            format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.data["id"]

    def _login(self, username):
        resp = self.client.post(
            "/api/auth/login/",
            {"username": username, "password": "Str0ng!Passw0rd"}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        return resp.data["access"]

    def _auth(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_full_flow_5_1_to_5_3(self):
        # 5.1 — register + login (professor and student).
        self._register("ostad1", "professor")
        self._register("daneshjoo1", "student")
        prof_token = self._login("ostad1")
        stud_token = self._login("daneshjoo1")

        # 5.2 — professor creates a course, a material and an exam.
        self._auth(prof_token)
        resp = self.client.post(
            "/api/courses/", {"title": "Networks", "description": "Intro"}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        course_id = resp.data["id"]
        resp = self.client.post(
            f"/api/courses/{course_id}/materials/",
            {"title": "Chapter 1", "text": "Basics", "status": "published"},
            format="multipart")
        self.assertEqual(resp.status_code, 201, resp.content)
        now = timezone.now()
        resp = self.client.post(
            f"/api/courses/{course_id}/exams/",
            {"title": "Midterm", "description": "", "is_published": True,
             "available_from": (now - timedelta(hours=1)).isoformat(),
             "available_to": (now + timedelta(hours=1)).isoformat(),
             "questions": [
                 {"text": "Q1", "qtype": "mcq", "options": ["a", "b"],
                  "correct_option": 1, "points": 2},
                 {"text": "Explain", "qtype": "descriptive", "points": 5}]},
            format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        exam_id = resp.data["id"]
        questions = resp.data["questions"]
        q_mcq = next(q for q in questions if q["qtype"] == "mcq")
        q_desc = next(q for q in questions if q["qtype"] == "descriptive")

        # 5.3 — before approval the student may not start the exam...
        self._auth(stud_token)
        resp = self.client.post(f"/api/exams/{exam_id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 403)
        # ...student requests access, professor approves.
        resp = self.client.post(f"/api/courses/{course_id}/request-access/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        req_id = resp.data["id"]
        self._auth(prof_token)
        resp = self.client.post(
            f"/api/courses/{course_id}/requests/{req_id}/approve/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)

        # Student now sees the material and the exam, and starts it.
        self._auth(stud_token)
        resp = self.client.get(f"/api/courses/{course_id}/materials/")
        self.assertEqual(len(resp.data["results"]), 1)
        self.assertEqual(resp.data["results"][0]["title"], "Chapter 1")
        resp = self.client.post(f"/api/exams/{exam_id}/start/", {}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        # No correct answers leak to the student in the start payload.
        self.assertNotIn("correct_option", resp.data["questions"][0])
        self.assertNotIn("correct_option", resp.data["questions"][1])
        resp = self.client.post(
            f"/api/exams/{exam_id}/answer/",
            {"question_id": q_mcq["id"], "selected_option": 1}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(
            f"/api/exams/{exam_id}/answer/",
            {"question_id": q_desc["id"], "text": "Because..."}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        resp = self.client.post(f"/api/exams/{exam_id}/submit/", {}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["status"], "waiting_grading")

        # Professor grades the descriptive answer (4/5); total = 2 + 4 = 6.
        self._auth(prof_token)
        resp = self.client.get(f"/api/exams/{exam_id}/attempts/")
        self.assertEqual(resp.status_code, 200)
        attempt = resp.data["results"][0]
        desc_answer_id = next(
            a["id"] for a in attempt["answers"] if a["question"]["id"] == q_desc["id"])
        resp = self.client.post(
            f"/api/exams/attempts/{attempt['id']}/grade/",
            {"answers": [{"answer_id": desc_answer_id, "score": 4}]}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["total_score"], 6)
        self.assertEqual(resp.data["status"], "graded")

        # Student sees the score and was notified about the grading.
        self._auth(stud_token)
        resp = self.client.get(f"/api/exams/{exam_id}/result/")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.data["total_score"], 6)
        resp = self.client.get("/api/notifications/")
        titles = [n["title"] for n in resp.data["results"]]
        self.assertTrue(any("نتیجه" in t for t in titles), titles)


class WebPushTests(TestCase):
    """Web Push subscriptions + exam-only system notifications.

    Only exam events (new published exam, grading result) trigger a push;
    material / membership events create in-app rows only.
    """

    def setUp(self):
        self.client = APIClient()
        self.professor = User.objects.create_user(username="ostad1", password="x", role="professor")
        self.student = User.objects.create_user(username="daneshjoo1", password="x", role="student")
        self.other = User.objects.create_user(username="other", password="x", role="student")
        self.course = Course.objects.create(title="Networks", professor=self.professor)
        CourseMembership.objects.create(user=self.student, course=self.course, status="approved")
        self.sub = {
            "endpoint": "https://push.example.com/endpoint-1",
            "keys": {"p256dh": "p256dh-key", "auth": "auth-key"},
        }

    def _subscribe(self, user, payload=None):
        self.client.force_authenticate(user=user)
        return self.client.post("/api/push/subscribe/", payload or self.sub, format="json")

    def _create_published_exam(self):
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/exams/",
            {"title": "Quiz", "description": "", "is_published": True,
             "questions": [{"text": "Q?", "qtype": "mcq", "options": ["x", "y"],
                            "correct_option": 0, "points": 1}]},
            format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.data["id"]

    def test_subscribe_requires_auth(self):
        resp = self.client.post("/api/push/subscribe/", self.sub, format="json")
        self.assertIn(resp.status_code, (401, 403))

    def test_subscribe_creates_and_duplicate_updates(self):
        resp = self._subscribe(self.student)
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(PushSubscription.objects.filter(user=self.student).count(), 1)
        # Re-subscribing from the same browser updates the keys, no duplicate.
        resp = self._subscribe(self.student, {
            "endpoint": self.sub["endpoint"],
            "keys": {"p256dh": "new-p256dh", "auth": "new-auth"},
        })
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(PushSubscription.objects.filter(user=self.student).count(), 1)
        self.assertEqual(
            PushSubscription.objects.get(user=self.student).p256dh, "new-p256dh")

    def test_subscribe_requires_endpoint_and_keys(self):
        resp = self._subscribe(self.student, {"endpoint": "", "keys": {}})
        self.assertEqual(resp.status_code, 400)

    def test_unsubscribe_removes_only_own_subscription(self):
        self._subscribe(self.student)
        self._subscribe(self.other, {
            "endpoint": self.sub["endpoint"],
            "keys": {"p256dh": "other-key", "auth": "other-auth"},
        })
        # The other student cannot delete the first student's subscription.
        self.client.force_authenticate(user=self.other)
        resp = self.client.post(
            "/api/push/unsubscribe/", {"endpoint": self.sub["endpoint"]}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertTrue(PushSubscription.objects.filter(user=self.student).exists())
        self.assertFalse(PushSubscription.objects.filter(user=self.other).exists())
        # The owner can delete their own.
        self.client.force_authenticate(user=self.student)
        resp = self.client.post(
            "/api/push/unsubscribe/", {"endpoint": self.sub["endpoint"]}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertFalse(PushSubscription.objects.filter(user=self.student).exists())

    def test_vapid_key_endpoint(self):
        self.client.force_authenticate(user=self.student)
        resp = self.client.get("/api/push/vapid-key/")
        self.assertEqual(resp.status_code, 503)  # not configured in tests
        with override_settings(WEBPUSH_VAPID_PUBLIC_KEY="test-public-key"):
            resp = self.client.get("/api/push/vapid-key/")
            self.assertEqual(resp.status_code, 200, resp.content)
            self.assertEqual(resp.data["public_key"], "test-public-key")

    @mock.patch("core.webpush.webpush")
    @override_settings(WEBPUSH_VAPID_PUBLIC_KEY="test-public-key",
                         WEBPUSH_VAPID_PRIVATE_KEY="test-private-key")
    def test_published_exam_triggers_push(self, mock_webpush):
        self._subscribe(self.student)
        exam_id = self._create_published_exam()
        self.assertEqual(mock_webpush.call_count, 1)
        payload = mock_webpush.call_args.kwargs["data"]
        self.assertIn("آزمون جدید", payload)
        self.assertIn(f"/exams/{exam_id}/take", payload)
        # The in-app notification is still created as well.
        self.assertTrue(Notification.objects.filter(
            user=self.student, title="آزمون جدید").exists())

    @mock.patch("core.webpush.webpush")
    def test_material_publish_does_not_trigger_push(self, mock_webpush):
        self._subscribe(self.student)
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/courses/{self.course.id}/materials/",
            {"title": "New notes", "text": "", "status": "published"}, format="multipart")
        self.assertEqual(resp.status_code, 201, resp.content)
        mock_webpush.assert_not_called()
        # But the in-app notification still exists.
        self.assertTrue(Notification.objects.filter(
            user=self.student, title__icontains="محتوای").exists())

    @mock.patch("core.webpush.webpush")
    @override_settings(WEBPUSH_VAPID_PUBLIC_KEY="test-public-key",
                         WEBPUSH_VAPID_PRIVATE_KEY="test-private-key")
    def test_grading_triggers_push(self, mock_webpush):
        self._subscribe(self.student)
        exam = Exam.objects.create(
            course=self.course, title="Essay", is_published=True, created_by=self.professor)
        question = Question.objects.create(
            exam=exam, text="Explain", qtype="descriptive", points=5)
        self.client.force_authenticate(user=self.student)
        self.client.post(f"/api/exams/{exam.id}/start/", {}, format="json")
        self.client.post(
            f"/api/exams/{exam.id}/answer/",
            {"question_id": question.id, "text": "Because..."}, format="json")
        self.client.post(f"/api/exams/{exam.id}/submit/", {}, format="json")
        attempt = ExamAttempt.objects.get(exam=exam, student=self.student)
        answer_id = attempt.answers.get(question=question).id
        mock_webpush.reset_mock()
        self.client.force_authenticate(user=self.professor)
        resp = self.client.post(
            f"/api/exams/attempts/{attempt.id}/grade/",
            {"answers": [{"answer_id": answer_id, "score": 4}]}, format="json")
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(mock_webpush.call_count, 1)
        self.assertIn("نتیجه آزمون", mock_webpush.call_args.kwargs["data"])

    @mock.patch("core.webpush.webpush")
    def test_push_without_vapid_keys_is_a_noop(self, mock_webpush):
        # No VAPID keys in the test settings: no push is attempted, but the
        # exam is still created and the in-app notification still exists.
        exam_id = self._create_published_exam()
        mock_webpush.assert_not_called()
        self.assertTrue(Notification.objects.filter(
            user=self.student, title="آزمون جدید").exists())

    @mock.patch("core.webpush.webpush")
    def test_push_accepts_pem_file_path_as_private_key(self, mock_webpush):
        # The documented setup points WEBPUSH_VAPID_PRIVATE_KEY at the PEM
        # file produced by `vapid --gen`; pywebpush must accept that path.
        import os
        import tempfile

        from py_vapid import Vapid

        from core.webpush import send_exam_push

        vapid = Vapid()
        vapid.generate_keys()
        with tempfile.NamedTemporaryFile(
                suffix=".pem", delete=False, mode="w") as tmp:
            vapid.save_key(tmp.name)
            pem_path = tmp.name
        try:
            PushSubscription.objects.create(
                user=self.student, endpoint=self.sub["endpoint"],
                p256dh="p256dh-key", auth="auth-key")
            with override_settings(
                    WEBPUSH_VAPID_PUBLIC_KEY="test-public-key",
                    WEBPUSH_VAPID_PRIVATE_KEY=pem_path):
                sent = send_exam_push(
                    [self.student], "آزمون جدید", "body", link="/exams")
            self.assertEqual(sent, 1)
            mock_webpush.assert_called_once()
        finally:
            os.unlink(pem_path)
