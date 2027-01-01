"""Virtual library views (proposal 3.4, UC-18..UC-23).

Public listing shows only approved + active resources. A professor
upload is published immediately (``status='approved'``); a student or
guest-student upload starts as ``status='pending'`` and is visible only
after a system admin approves it (UC-22); the admin may reject or
deactivate it (UC-23), with every decision recorded in
ModerationHistory. The admin may delete any resource at any time.
Download requires authentication.
"""
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.activity import log_activity
from core.permissions import IsAdmin
from .models import ModerationHistory, Resource
from .serializers import ModerationHistorySerializer, ResourceSerializer


class ResourceViewSet(viewsets.ModelViewSet):
    serializer_class = ResourceSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        # The public list shows only approved + active resources.
        # For detail actions a professor may also see their own uploads
        # (including ones still pending review), and an admin sees all.
        qs = Resource.objects.all().select_related("uploaded_by")
        if self.action == "list":
            qs = qs.filter(is_active=True, status=Resource.Status.APPROVED)
        elif self.request.user.role != "admin":
            qs = qs.filter(
                Q(is_active=True, status=Resource.Status.APPROVED)
                | Q(uploaded_by=self.request.user)
            )
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(title__icontains=search) | Q(author__icontains=search))
        category = self.request.query_params.get("category")
        if category:
            qs = qs.filter(category=category)
        author = self.request.query_params.get("author")
        if author:
            qs = qs.filter(author__icontains=author)
        return qs

    def perform_create(self, serializer):
        user = self.request.user
        if user.role == "admin":
            raise PermissionDenied("مدیر سامانه منابع کتابخانه را مدیریت می‌کند و خودش منبع بارگذاری نمی‌کند.")
        if user.role == "professor":
            # A professor's upload is published immediately — no admin
            # approval is needed.
            serializer.save(
                uploaded_by=user, status=Resource.Status.APPROVED, is_active=True
            )
            return
        # UC-18/UC-22: a student or guest-student upload waits for admin
        # review before it appears in the public list.
        serializer.save(uploaded_by=user, status=Resource.Status.PENDING)

    def _require_owner_or_admin(self, instance):
        if self.request.user.role == "admin":
            return
        if instance.uploaded_by_id != self.request.user.id:
            raise PermissionDenied("فقط کاربری که این منبع را بارگذاری کرده است (یا مدیر سامانه) می‌تواند آن را تغییر دهد.")

    def perform_update(self, serializer):
        self._require_owner_or_admin(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance):
        self._require_owner_or_admin(instance)
        # Real delete: files and moderation history cascade
        # (on_delete=CASCADE), so nothing orphaned is left behind.
        instance.delete()

    @action(detail=True, methods=["get"], url_path="download")
    def download(self, request, pk=None):
        resource = get_object_or_404(
            Resource, pk=pk, is_active=True, status=Resource.Status.APPROVED
        )
        primary = resource.files.filter(is_primary=True).first() or resource.files.first()
        if primary is None or not primary.file:
            return Response({"detail": "فایلی به این منبع پیوست نشده است."}, status=status.HTTP_404_NOT_FOUND)
        try:
            file_handle = primary.file.open("rb")
        except FileNotFoundError:
            return Response({"detail": "فایل پیوست‌شده در فضای ذخیره‌سازی یافت نشد."}, status=status.HTTP_404_NOT_FOUND)
        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=primary.file_name or primary.file.name,
        )

    # -- admin moderation (UC-22/UC-23) ------------------------------------
    def _moderate(self, request, pk, action):
        resource = get_object_or_404(Resource, pk=pk)
        reason = request.data.get("reason", "")
        if action == ModerationHistory.Action.APPROVE:
            resource.status = Resource.Status.APPROVED
            resource.is_active = True
        elif action == ModerationHistory.Action.REJECT:
            resource.status = Resource.Status.REJECTED
            resource.is_active = False
        elif action == ModerationHistory.Action.DEACTIVATE:
            resource.is_active = False
        elif action == ModerationHistory.Action.REACTIVATE:
            resource.is_active = True
            if resource.status == Resource.Status.REJECTED:
                resource.status = Resource.Status.APPROVED
        resource.save(update_fields=["status", "is_active"])
        ModerationHistory.objects.create(
            resource=resource, reviewed_by=request.user, action=action, reason=reason
        )
        log_activity(
            request.user, f"moderation_{action}",
            f"Resource '{resource.title}' {action} (reason: {reason})",
        )
        return Response(ResourceSerializer(resource).data)

    @action(detail=False, methods=["get"], url_path="moderation",
            permission_classes=[IsAuthenticated, IsAdmin])
    def moderation(self, request):
        """GET /api/library/resources/moderation/?status= — UC-22 queue."""
        qs = Resource.objects.all().select_related("uploaded_by").order_by("-created_at")
        status_filter = request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        page = self.paginate_queryset(qs)
        serializer = ResourceSerializer(page if page is not None else qs, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], url_path="approve",
            permission_classes=[IsAuthenticated, IsAdmin])
    def approve(self, request, pk=None):
        return self._moderate(request, pk, ModerationHistory.Action.APPROVE)

    @action(detail=True, methods=["post"], url_path="reject",
            permission_classes=[IsAuthenticated, IsAdmin])
    def reject(self, request, pk=None):
        return self._moderate(request, pk, ModerationHistory.Action.REJECT)

    @action(detail=True, methods=["post"], url_path="deactivate",
            permission_classes=[IsAuthenticated, IsAdmin])
    def deactivate(self, request, pk=None):
        return self._moderate(request, pk, ModerationHistory.Action.DEACTIVATE)

    @action(detail=True, methods=["post"], url_path="reactivate",
            permission_classes=[IsAuthenticated, IsAdmin])
    def reactivate(self, request, pk=None):
        return self._moderate(request, pk, ModerationHistory.Action.REACTIVATE)
