"""Virtual library resources (proposal 3.4).

Resources are added by professors (and via Django admin); students do
NOT upload to the library. A professor upload starts as
``status='pending'`` (UC-18) and becomes visible only after a system
admin approves it (UC-22); the admin may also reject or deactivate it
(UC-23), with every decision recorded in ModerationHistory.
"""
from django.conf import settings
from django.db import models


class Resource(models.Model):
    class Category(models.TextChoices):
        BOOK = "book", "کتاب"
        ARTICLE = "article", "مقاله"
        NOTES = "notes", "جزوه"
        VIDEO = "video", "ویدیو"
        OTHER = "other", "سایر"

    class Status(models.TextChoices):
        PENDING = "pending", "در انتظار بررسی"
        APPROVED = "approved", "تأییدشده"
        REJECTED = "rejected", "ردشده"

    title = models.CharField(max_length=250)
    author = models.CharField(max_length=200, blank=True)
    category = models.CharField(max_length=20, choices=Category.choices, default=Category.OTHER)
    description = models.TextField(blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="uploaded_resources"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.APPROVED)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title


class ResourceFile(models.Model):
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE, related_name="files")
    file = models.FileField(upload_to="library/")
    file_name = models.CharField(max_length=255, blank=True)
    size = models.PositiveBigIntegerField(default=0)
    is_primary = models.BooleanField(default=False)

    def __str__(self):
        return self.file_name or str(self.file)

    def save(self, *args, **kwargs):
        if self.file and not self.size:
            try:
                self.size = self.file.size
            except Exception:
                pass
        if self.file and not self.file_name:
            self.file_name = self.file.name.rsplit("/", 1)[-1]
        super().save(*args, **kwargs)


class ModerationHistory(models.Model):
    """UC-22/UC-23: one row per admin moderation decision on a resource."""

    class Action(models.TextChoices):
        APPROVE = "approve", "تأیید"
        REJECT = "reject", "رد"
        DEACTIVATE = "deactivate", "غیرفعال‌سازی"
        REACTIVATE = "reactivate", "فعال‌سازی مجدد"

    resource = models.ForeignKey(
        Resource, on_delete=models.CASCADE, related_name="moderation_history"
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="moderation_reviews"
    )
    action = models.CharField(max_length=20, choices=Action.choices)
    reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.resource.title}: {self.action} by {self.reviewed_by}"
