"""Custom user model.

Roles: professor (استاد), student (دانشجو), guest student
(دانشجوی مهمان), and system admin (مدیر سامانه, UC-24..UC-26).
The admin role is an application-level role (in addition to Django's
built-in admin site): an admin manages users, courses, library
moderation and activity logs through the /api/admin/ endpoints, and
approves/rejects registrations when the admin-approval policy is on.
Self-registration as admin is NOT allowed (see serializers).
Passwords are hashed with Django's built-in hashing, never plaintext.
"""
import secrets
from datetime import timedelta

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone


class User(AbstractUser):
    class Role(models.TextChoices):
        PROFESSOR = "professor", "استاد"
        STUDENT = "student", "دانشجو"
        GUEST = "guest", "دانشجوی مهمان"
        ADMIN = "admin", "مدیر سامانه"

    class ApprovalStatus(models.TextChoices):
        PENDING = "pending", "در انتظار بررسی"
        APPROVED = "approved", "تأییدشده"
        REJECTED = "rejected", "ردشده"

    role = models.CharField(
        max_length=20, choices=Role.choices, default=Role.STUDENT
    )
    student_number = models.CharField(max_length=50, blank=True)
    teacher_code = models.CharField(max_length=50, blank=True)
    full_name = models.CharField(max_length=150, blank=True)
    # UC-06/UC-07: used only when ADMIN_APPROVAL_REQUIRED is on.
    # Default 'approved' keeps the open-registration policy.
    approval_status = models.CharField(
        max_length=20,
        choices=ApprovalStatus.choices,
        default=ApprovalStatus.APPROVED,
    )

    class Meta:
        verbose_name = "user"
        verbose_name_plural = "users"

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"


class ResetCode(models.Model):
    """6-digit password-reset code, valid 15 minutes, single use."""

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="reset_codes"
    )
    code = models.CharField(max_length=6)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"ResetCode for {self.user.username} (used={self.used})"

    @classmethod
    def create_for_user(cls, user):
        code = f"{secrets.randbelow(900000) + 100000:06d}"
        return cls.objects.create(
            user=user,
            code=code,
            expires_at=timezone.now() + timedelta(minutes=15),
        )

    def is_valid(self):
        return not self.used and timezone.now() <= self.expires_at
