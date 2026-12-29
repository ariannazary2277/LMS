from django.contrib import admin

from .models import ActivityLog


@admin.register(ActivityLog)
class ActivityLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "user", "action", "details")
    list_filter = ("action",)
    search_fields = ("user__username", "action", "details")
    readonly_fields = ("created_at",)
