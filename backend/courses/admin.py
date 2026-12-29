from django.contrib import admin

from .models import Attachment, Course, CourseMaterial, CourseMembership


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("title", "professor", "is_active", "created_at")
    list_filter = ("is_active",)
    search_fields = ("title", "professor__username")


@admin.register(CourseMembership)
class CourseMembershipAdmin(admin.ModelAdmin):
    list_display = ("user", "course", "status", "granted_directly", "requested_at")
    list_filter = ("status", "granted_directly")
    search_fields = ("user__username", "course__title")


class AttachmentInline(admin.TabularInline):
    model = Attachment
    extra = 0


@admin.register(CourseMaterial)
class CourseMaterialAdmin(admin.ModelAdmin):
    list_display = ("title", "course", "status", "created_by", "created_at")
    list_filter = ("status",)
    search_fields = ("title", "course__title")
    inlines = [AttachmentInline]
