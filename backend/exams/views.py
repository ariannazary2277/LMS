"""Exam and notification views (proposal 3.5 / 5.3, complementary 4.1/4.2)."""
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.notifications import notify_users
from core.permissions import user_can_access_course
from courses.models import Course
from .models import Answer, Exam, ExamAttempt, Notification, Question
from .serializers import (
    ExamAttemptSerializer,
    ExamCreateSerializer,
    ExamSerializer,
    NotificationSerializer,
    QuestionPublicSerializer,
)


def _is_professor_of_course(user, course):
    return user.role == "professor" and course.professor_id == user.id


def _is_admin(user):
    return user.role == "admin" or user.is_superuser


def _can_manage_exam(user, course):
    """Owner professor or system admin may edit/delete/grade an exam."""
    return _is_professor_of_course(user, course) or _is_admin(user)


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
            if _is_professor_of_course(user, course) or _is_admin(user):
                return Exam.objects.filter(course=course)
            if user_can_access_course(user, course):
                return Exam.objects.filter(course=course, is_published=True)
            raise PermissionDenied("به این دوره دسترسی ندارید.")
        # Detail routes (/api/exams/{id}/...): professor sees own courses'
        # exams; admins see every exam; students/guests see published
        # exams of allowed courses.
        if _is_admin(user):
            return Exam.objects.all()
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
        if _is_professor_of_course(user, exam.course) or _is_admin(user):
            return exam
        # Students may only touch published exams of courses they can access.
        if not exam.is_published or not user_can_access_course(user, exam.course):
            raise PermissionDenied("به این آزمون دسترسی ندارید.")
        return exam

    def perform_create(self, serializer):
        course = self._course_from_url()
        if course is None:
            raise PermissionDenied("آزمون‌ها درون یک دوره ایجاد می‌شوند.")
        if not _is_professor_of_course(self.request.user, course):
            raise PermissionDenied("فقط استاد دوره می‌تواند آزمون ایجاد کند.")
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
                     f"آزمون جدید «{exam.title}» در دوره «{course.title}» منتشر شد.",
                     link=f"/exams/{exam.id}/take")

    def perform_update(self, serializer):
        exam = self.get_object()
        if not _can_manage_exam(self.request.user, exam.course):
            raise PermissionDenied("فقط استاد دوره یا مدیر سامانه می‌تواند آزمون را ویرایش کند.")
        was_published = exam.is_published
        exam = serializer.save()
        # Notify only on the unpublished -> published transition, so
        # editing an already-published exam (or unpublishing) stays silent.
        if exam.is_published and not was_published:
            self._notify_exam_published(exam)

    def perform_destroy(self, instance):
        if not _can_manage_exam(self.request.user, instance.course):
            raise PermissionDenied("فقط استاد دوره یا مدیر سامانه می‌تواند آزمون را حذف کند.")
        instance.delete()

    # -- student-facing exam flow -------------------------------------------
    @action(detail=True, methods=["post"], url_path="start")
    def start(self, request, pk=None):
        exam = self.get_object()
        if request.user.role in ("professor", "admin") or request.user.is_superuser:
            return Response({"detail": "استاد و مدیر سامانه در آزمون شرکت نمی‌کنند."}, status=status.HTTP_403_FORBIDDEN)
        if not exam.is_published:
            return Response({"detail": "این آزمون منتشر نشده است."}, status=status.HTTP_400_BAD_REQUEST)
        now = timezone.now()
        if exam.available_from and now < exam.available_from:
            return Response({"detail": "این آزمون هنوز شروع نشده است."}, status=status.HTTP_400_BAD_REQUEST)
        if exam.available_to and now > exam.available_to:
            return Response({"detail": "مهلت شرکت در این آزمون به پایان رسیده است."}, status=status.HTTP_400_BAD_REQUEST)
        existing = ExamAttempt.objects.filter(exam=exam, student=request.user).first()
        if existing is not None:
            if existing.status == ExamAttempt.Status.IN_PROGRESS and existing.is_past_deadline():
                # The student never submitted: close the timed-out attempt
                # instead of leaving it stuck in progress forever.
                _finalize_attempt(existing)
                return Response(
                    {"detail": "زمان آزمون به پایان رسید؛ پاسخ‌های شما به‌صورت خودکار ثبت شدند."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            return Response({"detail": "شما پیش‌تر در این آزمون شرکت کرده‌اید."}, status=status.HTTP_400_BAD_REQUEST)
        attempt = ExamAttempt.objects.create(exam=exam, student=request.user)
        data = ExamAttemptSerializer(attempt).data
        data["questions"] = QuestionPublicSerializer(exam.questions.all(), many=True).data
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="answer")
    def answer(self, request, pk=None):
        exam = self.get_object()
        attempt = get_object_or_404(ExamAttempt, exam=exam, student=request.user)
        if attempt.status != ExamAttempt.Status.IN_PROGRESS:
            return Response({"detail": "این تلاش پیش‌تر ثبت شده است."}, status=status.HTTP_400_BAD_REQUEST)
        if attempt.is_past_deadline():
            _finalize_attempt(attempt)
            return Response(
                {"detail": "زمان آزمون به پایان رسید؛ پاسخ‌های شما به‌صورت خودکار ثبت شدند."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        question_id = request.data.get("question_id")
        question = get_object_or_404(Question, pk=question_id, exam=exam)
        answer, _ = Answer.objects.get_or_create(attempt=attempt, question=question)
        if "selected_option" in request.data:
            if question.qtype != Question.QType.MCQ:
                return Response({"detail": "این پرسش گزینه‌ای ندارد."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                selected = int(request.data.get("selected_option"))
            except (TypeError, ValueError):
                return Response({"detail": "گزینه انتخاب‌شده باید شماره یکی از گزینه‌ها باشد."}, status=status.HTTP_400_BAD_REQUEST)
            options = question.options or []
            if not 0 <= selected < len(options):
                return Response({"detail": "گزینه انتخاب‌شده خارج از بازه مجاز است."}, status=status.HTTP_400_BAD_REQUEST)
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
            return Response({"detail": "این تلاش پیش‌تر ثبت شده است."}, status=status.HTTP_400_BAD_REQUEST)
        # Auto-grade the MCQ answers and close the attempt (also the
        # auto-submit path when the time limit has already expired).
        _finalize_attempt(attempt)
        return Response(ExamAttemptSerializer(attempt).data)

    @action(detail=True, methods=["get"], url_path="result")
    def result(self, request, pk=None):
        exam = self.get_object()
        if not exam.show_result:
            return Response({"detail": "نتیجه این آزمون نمایش داده نمی‌شود."}, status=status.HTTP_403_FORBIDDEN)
        attempt = get_object_or_404(ExamAttempt, exam=exam, student=request.user)
        if attempt.status not in (ExamAttempt.Status.WAITING_GRADING, ExamAttempt.Status.GRADED):
            return Response({"detail": "این آزمون هنوز ثبت نشده است."}, status=status.HTTP_403_FORBIDDEN)
        return Response(ExamAttemptSerializer(attempt).data)

    @action(detail=True, methods=["get"], url_path="attempts")
    def attempts(self, request, pk=None):
        exam = self.get_object()
        if not _can_manage_exam(request.user, exam.course):
            raise PermissionDenied("فقط استاد دوره یا مدیر سامانه می‌تواند تلاش‌ها را مشاهده کند.")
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
        if not _can_manage_exam(request.user, attempt.exam.course):
            raise PermissionDenied("فقط استاد دوره یا مدیر سامانه می‌تواند تلاش‌ها را تصحیح کند.")
        if attempt.status == ExamAttempt.Status.IN_PROGRESS:
            return Response({"detail": "این تلاش هنوز ثبت نشده است."}, status=status.HTTP_400_BAD_REQUEST)
        items = request.data.get("answers", [])
        if not isinstance(items, list):
            return Response({"detail": "پاسخ‌ها باید به‌صورت فهرست ارسال شوند."}, status=status.HTTP_400_BAD_REQUEST)
        for item in items:
            if not isinstance(item, dict):
                return Response({"detail": "هر پاسخ باید یک مورد معتبر باشد."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                answer_id = int(item.get("answer_id"))
            except (TypeError, ValueError):
                return Response({"detail": "شناسه پاسخ باید عدد صحیح باشد."}, status=status.HTTP_400_BAD_REQUEST)
            answer = get_object_or_404(Answer, pk=answer_id, attempt=attempt)
            try:
                score = float(item.get("score"))
            except (TypeError, ValueError):
                return Response({"detail": "نمره باید عدد باشد."}, status=status.HTTP_400_BAD_REQUEST)
            if score < 0 or score > answer.question.points:
                return Response(
                    {"detail": f"نمره باید بین صفر تا {answer.question.points} باشد."},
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
                     f"آزمون «{attempt.exam.title}» تصحیح شد. نمره شما: {total}.",
                     # No /exams/{id}/result frontend route exists: a re-visit
                     # of /exams/{id}/take only shows the pre-start screen
                     # (re-start is rejected as "already have an attempt"),
                     # so send the student to the exams list instead.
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
