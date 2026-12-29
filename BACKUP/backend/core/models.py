"""Activity log (UC-26: مشاهده گزارش فعالیت‌ها).

Every admin decision and every login/registration is recorded here so
the system admin can review who did what and when.
"""
from django.conf import settings
from django.db import models


class ActivityLog(models.Model):
    """One recorded event in the system."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="activity_logs",
    )
    action = models.CharField(max_length=100)
    details = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.created_at:%Y-%m-%d %H:%M} {self.user} {self.action}"
