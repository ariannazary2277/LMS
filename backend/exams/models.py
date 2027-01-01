"""Exam, question, attempt, answer and notification models.

Exam time limit (proposal 4.2) and notifications (proposal 4.1) are
COMPLEMENTARY features: included here, clearly marked as such.
"""
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


class Exam(models.Model):
    course = models.ForeignKey("courses.Course", on_delete=models.CASCADE, related_name="exams")
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    # COMPLEMENTARY (proposal 4.2): time limit in minutes; None = no limit.
    time_limit_minutes = models.PositiveIntegerField(null=True, blank=True)
    # Exam availability window (sequence diagram: a student may start only
    # within the time window). Both null = always available.
    available_from = models.DateTimeField(null=True, blank=True)
    available_to = models.DateTimeField(null=True, blank=True)
    show_result = models.BooleanField(default=True)
    is_published = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="created_exams"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({self.course})"


class Question(models.Model):
    class QType(models.TextChoices):
        MCQ = "mcq", "چهارگزینه‌ای"
        DESCRIPTIVE = "descriptive", "تشریحی"

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="questions")
    text = models.TextField()
    qtype = models.CharField(max_length=20, choices=QType.choices, default=QType.MCQ)
    options = models.JSONField(null=True, blank=True)  # list of strings for MCQ
    correct_option = models.IntegerField(null=True, blank=True)
    points = models.PositiveIntegerField(default=1)

    def __str__(self):
        return self.text[:80]


class ExamAttempt(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "در حال برگزاری"
        SUBMITTED = "submitted", "ارسال شده"
        WAITING_GRADING = "waiting_grading", "در انتظار تصحیح"
        GRADED = "graded", "تصحیح شده"

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="attempts")
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="exam_attempts"
    )
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.IN_PROGRESS)
    total_score = models.FloatField(null=True, blank=True)

    class Meta:
        unique_together = ("exam", "student")
        ordering = ["-started_at"]

    def __str__(self):
        return f"{self.student} - {self.exam} ({self.status})"

    @property
    def deadline(self):
        """COMPLEMENTARY (proposal 4.2): attempt deadline from the time limit."""
        if self.exam.time_limit_minutes is None:
            return None
        return self.started_at + timedelta(minutes=self.exam.time_limit_minutes)

    def is_past_deadline(self):
        deadline = self.deadline
        return deadline is not None and timezone.now() > deadline


class Answer(models.Model):
    attempt = models.ForeignKey(ExamAttempt, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="answers")
    selected_option = models.IntegerField(null=True, blank=True)
    text = models.TextField(blank=True)
    score = models.FloatField(null=True, blank=True)
    is_graded = models.BooleanField(default=False)

    class Meta:
        unique_together = ("attempt", "question")

    def __str__(self):
        return f"Answer to {self.question_id} in attempt {self.attempt_id}"


class Notification(models.Model):
    """COMPLEMENTARY (proposal 4.1): in-app notifications."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    title = models.CharField(max_length=200)
    message = models.TextField(blank=True)
    link = models.CharField(max_length=500, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} -> {self.user}"


class PushSubscription(models.Model):
    """A browser Web Push subscription for one user.

    Only EXAM events are delivered as system (OS/browser) notifications;
    every other event stays in-app only (see core/webpush.py). The
    subscription keys come from the browser's PushManager; the VAPID
    private key that signs the push is never stored here — it lives in
    the WEBPUSH_VAPID_PRIVATE_KEY environment variable.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="push_subscriptions"
    )
    endpoint = models.URLField(max_length=500)
    p256dh = models.CharField(max_length=200)
    auth = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "endpoint"], name="unique_push_subscription")
        ]
        ordering = ["-created_at"]

    def __str__(self):
        return f"push subscription for {self.user} ({self.endpoint[:60]})"
