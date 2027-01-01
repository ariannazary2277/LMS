"""Exam and notification views (proposal 3.5 / 5.3, complementary 4.1/4.2)."""
from django.conf import settings
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.notifications import notify_users
from core.permissions import user_can_access_course
from core.webpush import send_exam_push
from courses.models import Course
from .models import Answer, Exam, ExamAttempt, Notification, PushSubscription, Question
from .serializers import (
    ExamAttemptSerializer,
    ExamCreateSerializer,
    ExamSerializer,
    NotificationSerializer,
    QuestionPublicSerializer,
)


def _is_professor_of_course(user, course):
    return user.role == "professor" and course.professor_id == user.id


def _finalize_attempt(attempt):
    """Grade the MCQ answers and close an attempt.

    Used by ``submit`` and when the time limit expires: an attempt that
    runs out of time is auto-submitted with whatever answers were saved,
    so it never stays stuck ``in_progress`` forever.
    """
    total = 0.0
    has_descriptive = False
    for answer in attempt.answers.select_related("question"):
        q = answer.question
        if q.qtype == Question.QType.MCQ:
            correct = answer.selected_option == q.correct_option
            answer.score = float(q.points) if correct else 0.0
            answer.is_graded = True
            answer.save(update_fields=["score", "is_graded"])
            total += answer.score
        else:
            has_descriptive = True
    attempt.submitted_at = timezone.now()
    if has_descriptive:
        attempt.status = ExamAttempt.Status.WAITING_GRADING
        attempt.total_score = None
    else:
        attempt.status = ExamAttempt.Status.GRADED
        attempt.total_score = total
    attempt.save(update_fields=["submitted_at", "status", "total_score"])
    return attempt


class ExamViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return ExamCreateSerializer
        return ExamSerializer

    def _course_from_url(self):
        course_pk = self.kwargs.get("course_pk")
        if course_pk is not None:
            return get_object_or_404(Course, pk=course_pk)
        return None

    def get_queryset(self):
        user = self.request.user
        course = self._course_from_url()
        if course is not None:
            if _is_professor_of_course(user, course):
                return Exam.objects.filter(course=course)
            if user_can_access_course(user, course):
                return Exam.objects.filter(course=course, is_published=True)
            raise PermissionDenied("You do not have access to this course.")
        # Detail routes (/api/exams/{id}/...): professor sees own courses'
        # exams; students/guests see published exams of allowed courses.
        if user.role == "professor":
            return Exam.objects.filter(course__professor=user)
        return Exam.objects.filter(
            is_published=True,
            course__memberships__user=user,
            course__memberships__status="approved",
        ).distinct()

    def get_object(self):
        exam = get_object_or_404(Exam, pk=self.kwargs["pk"])
        user = self.request.user
        if _is_professor_of_course(user, exam.course):
            return exam
        # Students may only touch published exams of courses they can access.
        if not exam.is_published or not user_can_access_course(user, exam.course):
            raise PermissionDenied("You do not have access to this exam.")
        return exam

    def perform_create(self, serializer):
        course = self._course_from_url()
        if course is None:
            raise PermissionDenied("Exams are created under a course.")
        if not _is_professor_of_course(self.request.user, course):
            raise PermissionDenied("Only the course professor may create exams.")
        exam = serializer.save(course=course, created_by=self.request.user)
        if exam.is_published:
            self._notify_exam_published(exam)

    def _notify_exam_published(self, exam):
        from django.contrib.auth import get_user_model

        course = exam.course
        members = get_user_model().objects.filter(
            course_memberships__course=course,
            course_memberships__status="approved",
        ).distinct()
        notify_users(list(members), "آزمون جدید",
                     f"A new exam '{exam.title}' was published in {course.title}.",
                     link=f"/exams/{exam.id}/take")
        # System notification (Web Push) — exam events only; every other
        # event stays in-app only. In-app rows above are still created.
        send_exam_push(list(members), "آزمون جدید",
                       f"A new exam '{exam.title}' was published in {course.title}.",
                       link=f"/exams/{exam.id}/take")

    def perform_update(self, serializer):
        exam = self.get_object()
        if not _is_professor_of_course(self.request.user, exam.course):
            raise PermissionDenied("Only the course professor may edit exams.")
        was_published = exam.is_published
        exam = serializer.save()
        # Notify only on the unpublished -> published transition, so
        # editing an already-published exam (or unpublishing) stays silent.
        if exam.is_published and not was_published:
            self._notify_exam_published(exam)

    def perform_destroy(self, instance):
        if not _is_professor_of_course(self.request.user, instance.course):
            raise PermissionDenied("Only the course professor may delete exams.")
        instance.delete()

    # -- student-facing exam flow -------------------------------------------
    @action(detail=True, methods=["post"], url_path="start")
    def start(self, request, pk=None):
        exam = self.get_object()
        if not exam.is_published:
            return Response({"detail": "This exam is not published."}, status=status.HTTP_400_BAD_REQUEST)
        now = timezone.now()
        if exam.available_from and now < exam.available_from:
            return Response({"detail": "This exam has not started yet."}, status=status.HTTP_400_BAD_REQUEST)
        if exam.available_to and now > exam.available_to:
            return Response({"detail": "This exam is no longer available."}, status=status.HTTP_400_BAD_REQUEST)
        existing = ExamAttempt.objects.filter(exam=exam, student=request.user).first()
        if existing is not None:
            if existing.status == ExamAttempt.Status.IN_PROGRESS and existing.is_past_deadline():
                # The student never submitted: close the timed-out attempt
                # instead of leaving it stuck in progress forever.
                _finalize_attempt(existing)
                return Response(
                    {"detail": "The exam time limit expired; your attempt was auto-submitted."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            return Response({"detail": "You already have an attempt for this exam."}, status=status.HTTP_400_BAD_REQUEST)
        attempt = ExamAttempt.objects.create(exam=exam, student=request.user)
        data = ExamAttemptSerializer(attempt).data
        data["questions"] = QuestionPublicSerializer(exam.questions.all(), many=True).data
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="answer")
    def answer(self, request, pk=None):
        exam = self.get_object()
        attempt = get_object_or_404(ExamAttempt, exam=exam, student=request.user)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            return Response({"detail": "This attempt has already been submitted."}, status=status.HTTP_400_BAD_REQUEST)
        if attempt.is_past_deadline():
            _finalize_attempt(attempt)
            return Response(
                {"detail": "The exam time limit has expired; your attempt was auto-submitted."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        question_id = request.data.get("question_id")
        question = get_object_or_404(Question, pk=question_id, exam=exam)
        answer, _ = Answer.objects.get_or_create(attempt=attempt, question=question)
        if "selected_option" in request.data:
            if question.qtype != Question.QType.MCQ:
                return Response({"detail": "This question has no options."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                selected = int(request.data.get("selected_option"))
            except (TypeError, ValueError):
                return Response({"detail": "selected_option must be an option index."}, status=status.HTTP_400_BAD_REQUEST)
            options = question.options or []
            if not 0 <= selected < len(options):
                return Response({"detail": "selected_option is out of range."}, status=status.HTTP_400_BAD_REQUEST)
            answer.selected_option = selected
        if "text" in request.data:
            answer.text = request.data.get("text") or ""
        answer.save()
        return Response({"id": answer.id, "question": question.id,
                         "selected_option": answer.selected_option, "text": answer.text})

    @action(detail=True, methods=["post"], url_path="submit")
    def submit(self, request, pk=None):
        exam = self.get_object()
        attempt = get_object_or_404(ExamAttempt, exam=exam, student=request.user)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            return Response({"detail": "This attempt has already been submitted."}, status=status.HTTP_400_BAD_REQUEST)
        # Auto-grade the MCQ answers and close the attempt (also the
        # auto-submit path when the time limit has already expired).
        _finalize_attempt(attempt)
        return Response(ExamAttemptSerializer(attempt).data)

    @action(detail=True, methods=["get"], url_path="result")
    def result(self, request, pk=None):
        exam = self.get_object()
        if not exam.show_result:
            return Response({"detail": "Results are not shown for this exam."}, status=status.HTTP_403_FORBIDDEN)
        attempt = get_object_or_404(ExamAttempt, exam=exam, student=request.user)
        if attempt.status not in (ExamAttempt.Status.WAITING_GRADING, ExamAttempt.Status.GRADED):
            return Response({"detail": "This exam has not been submitted yet."}, status=status.HTTP_403_FORBIDDEN)
        return Response(ExamAttemptSerializer(attempt).data)

    @action(detail=True, methods=["get"], url_path="attempts")
    def attempts(self, request, pk=None):
        exam = self.get_object()
        if not _is_professor_of_course(request.user, exam.course):
            raise PermissionDenied("Only the course professor may list attempts.")
        qs = exam.attempts.all().order_by("-started_at")
        page = self.paginate_queryset(qs)
        if page is not None:
            return self.get_paginated_response(ExamAttemptSerializer(page, many=True).data)
        return Response(ExamAttemptSerializer(qs, many=True).data)

    # -- professor grading ----------------------------------------------------
    @action(detail=True, methods=["post"], url_path="grade", url_name="grade-attempt")
    def grade_attempt(self, request, pk=None):
        """POST /api/exams/attempts/{aid}/grade/ {answers:[{answer_id, score}]}.

        Routed explicitly in exams/urls.py (pk here is the attempt id).
        """
        attempt = get_object_or_404(ExamAttempt, pk=pk)
        if not _is_professor_of_course(request.user, attempt.exam.course):
            raise PermissionDenied("Only the course professor may grade attempts.")
        if attempt.status == ExamAttempt.Status.IN_PROGRESS:
            return Response({"detail": "This attempt has not been submitted yet."}, status=status.HTTP_400_BAD_REQUEST)
        items = request.data.get("answers", [])
        if not isinstance(items, list):
            return Response({"detail": "answers must be a list."}, status=status.HTTP_400_BAD_REQUEST)
        for item in items:
            if not isinstance(item, dict):
                return Response({"detail": "Each answer must be an object."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                answer_id = int(item.get("answer_id"))
            except (TypeError, ValueError):
                return Response({"detail": "answer_id must be an integer."}, status=status.HTTP_400_BAD_REQUEST)
            answer = get_object_or_404(Answer, pk=answer_id, attempt=attempt)
            try:
                score = float(item.get("score"))
            except (TypeError, ValueError):
                return Response({"detail": "score must be a number."}, status=status.HTTP_400_BAD_REQUEST)
            if score < 0 or score > answer.question.points:
                return Response(
                    {"detail": f"score must be between 0 and {answer.question.points}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            answer.score = score
            answer.is_graded = True
            answer.save(update_fields=["score", "is_graded"])
        total = sum(a.score or 0 for a in attempt.answers.all())
        attempt.total_score = total
        attempt.status = ExamAttempt.Status.GRADED
        attempt.save(update_fields=["total_score", "status"])
        notify_users([attempt.student], "نتیجه آزمون",
                     f"Your exam '{attempt.exam.title}' has been graded. Score: {total}.",
                     # No /exams/{id}/result frontend route exists: a re-visit
                     # of /exams/{id}/take only shows the pre-start screen
                     # (re-start is rejected as "already have an attempt"),
                     # so send the student to the exams list instead.
                     link="/exams")
        # System notification (Web Push) — exam events only.
        send_exam_push([attempt.student], "نتیجه آزمون",
                       f"Your exam '{attempt.exam.title}' has been graded. Score: {total}.",
                       link="/exams")
        return Response(ExamAttemptSerializer(attempt).data)


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    """GET /api/notifications/ (own only); POST /api/notifications/{id}/read/"""

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)

    @action(detail=True, methods=["post"], url_path="read")
    def mark_read(self, request, pk=None):
        notification = get_object_or_404(Notification, pk=pk, user=request.user)
        notification.is_read = True
        notification.save(update_fields=["is_read"])
        return Response(NotificationSerializer(notification).data)


# -- Web Push subscriptions (exam events only) ------------------------------
# The browser subscribes from the Notifications page; the VAPID public key
# is served here so the private key never leaves the server. A user can
# only manage their own subscriptions.


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def vapid_public_key(request):
    """GET /api/push/vapid-key/ — the VAPID public key for subscribing."""
    if not settings.WEBPUSH_VAPID_PUBLIC_KEY:
        return Response(
            {"detail": "Web Push is not configured on this server."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({"public_key": settings.WEBPUSH_VAPID_PUBLIC_KEY})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def push_subscribe(request):
    """POST /api/push/subscribe/ {endpoint, keys: {p256dh, auth}}.

    Upserts the subscription for the logged-in user (re-subscribing from
    the same browser updates the keys instead of duplicating the row).
    """
    endpoint = (request.data.get("endpoint") or "").strip()
    keys = request.data.get("keys") or {}
    p256dh = (keys.get("p256dh") or "").strip()
    auth = (keys.get("auth") or "").strip()
    if not endpoint or not p256dh or not auth:
        return Response(
            {"detail": "endpoint and keys.p256dh / keys.auth are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    PushSubscription.objects.update_or_create(
        user=request.user, endpoint=endpoint,
        defaults={"p256dh": p256dh, "auth": auth},
    )
    return Response({"detail": "Push subscription saved."}, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def push_unsubscribe(request):
    """POST /api/push/unsubscribe/ {endpoint} — delete own subscription."""
    endpoint = (request.data.get("endpoint") or "").strip()
    if endpoint:
        PushSubscription.objects.filter(user=request.user, endpoint=endpoint).delete()
    return Response({"detail": "Push subscription removed."})
