from django.contrib import admin

from .models import ModerationHistory, Resource, ResourceFile


class ModerationHistoryInline(admin.TabularInline):
    model = ModerationHistory
    extra = 0
    readonly_fields = ("reviewed_by", "action", "reason", "created_at")


class ResourceFileInline(admin.TabularInline):
    model = ResourceFile
    extra = 0


@admin.register(Resource)
class ResourceAdmin(admin.ModelAdmin):
    list_display = ("title", "author", "category", "status", "uploaded_by", "is_active", "created_at")
    list_filter = ("category", "status", "is_active")
    search_fields = ("title", "author")
    inlines = [ResourceFileInline, ModerationHistoryInline]


@admin.register(ResourceFile)
class ResourceFileAdmin(admin.ModelAdmin):
    list_display = ("file_name", "resource", "size", "is_primary")


@admin.register(ModerationHistory)
class ModerationHistoryAdmin(admin.ModelAdmin):
    list_display = ("resource", "action", "reviewed_by", "created_at")
    list_filter = ("action",)
    search_fields = ("resource__title", "reviewed_by__username")
