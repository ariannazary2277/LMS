from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import ResetCode, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "full_name", "role", "email", "is_active", "approval_status", "is_staff")
    list_filter = ("role", "is_active", "approval_status", "is_staff")
    search_fields = ("username", "full_name", "email", "student_number", "teacher_code")
    fieldsets = BaseUserAdmin.fieldsets + (
        ("LMS profile", {"fields": ("role", "full_name", "student_number", "teacher_code", "approval_status")}),
    )
    add_fieldsets = BaseUserAdmin.add_fieldsets + (
        ("LMS profile", {"fields": ("role", "full_name", "student_number", "teacher_code", "approval_status")}),
    )


@admin.register(ResetCode)
class ResetCodeAdmin(admin.ModelAdmin):
    list_display = ("user", "code", "created_at", "expires_at", "used")
    list_filter = ("used",)
    search_fields = ("user__username",)
