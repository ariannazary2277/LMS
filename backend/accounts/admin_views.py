"""System-admin panel API (UC-24, UC-25, UC-26, UC-06/UC-07).

All endpoints require the ``admin`` role (or Django superuser) — see
``core.permissions.IsAdmin``. The admin can:

- UC-24: list users and activate / deactivate accounts.
- UC-06/UC-07: list pending registrations and approve / reject them
  (only meaningful when ADMIN_APPROVAL_REQUIRED is on; otherwise the
  list is empty because registrations are approved immediately).
- UC-25: list all courses and activate / deactivate them.
- UC-26: list the activity log, filterable by user / action / date.
"""
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_datetime
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.activity import log_activity
from core.models import ActivityLog
from core.permissions import IsAdmin
from courses.models import Course
from courses.serializers import CourseSerializer
from .serializers import UserSerializer

User = get_user_model()


class AdminUserListView(generics.ListAPIView):
    """GET /api/admin/users/?role=&is_active=&search= — UC-24."""

    serializer_class = UserSerializer
    permission_classes = [IsAdmin]

    def get_queryset(self):
        qs = User.objects.all().order_by("-date_joined")
        role = self.request.query_params.get("role")
        if role:
            qs = qs.filter(role=role)
        is_active = self.request.query_params.get("is_active")
        if is_active in ("true", "false"):
            qs = qs.filter(is_active=is_active == "true")
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(
                Q(username__icontains=search)
                | Q(full_name__icontains=search)
                | Q(email__icontains=search)
            )
        return qs


class AdminUserSetActiveView(APIView):
    """POST /api/admin/users/{id}/set-active/ {is_active: bool} — UC-24."""

    permission_classes = [IsAdmin]

    def post(self, request, pk):
        user = get_object_or_404(User, pk=pk)
        is_active = request.data.get("is_active")
        if not isinstance(is_active, bool):
            return Response(
                {"detail": "is_active (true/false) is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if user == request.user and not is_active:
            return Response(
                {"detail": "You cannot deactivate your own admin account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = is_active
        user.save(update_fields=["is_active"])
        log_activity(
            request.user, "admin_user_set_active",
            f"Set {user.username} active={is_active}",
        )
        return Response(UserSerializer(user).data)


class AdminRegistrationListView(generics.ListAPIView):
    """GET /api/admin/registrations/ — pending approvals (UC-06/UC-07)."""

    serializer_class = UserSerializer
    permission_classes = [IsAdmin]

    def get_queryset(self):
        return User.objects.filter(
            approval_status=User.ApprovalStatus.PENDING
        ).order_by("date_joined")


class AdminRegistrationDecisionView(APIView):
    """POST /api/admin/registrations/{id}/approve/ or .../reject/."""

    permission_classes = [IsAdmin]

    def post(self, request, pk, decision):
        user = get_object_or_404(User, pk=pk)
        if user.approval_status != User.ApprovalStatus.PENDING:
            return Response(
                {"detail": "This registration has already been decided."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if decision == "approve":
            user.approval_status = User.ApprovalStatus.APPROVED
            user.is_active = True
        elif decision == "reject":
            user.approval_status = User.ApprovalStatus.REJECTED
            user.is_active = False
        else:
            return Response(
                {"detail": "decision must be 'approve' or 'reject'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.save(update_fields=["approval_status", "is_active"])
        log_activity(
            request.user, f"admin_registration_{decision}",
            f"{decision} registration of {user.username}",
        )
        return Response(UserSerializer(user).data)


class AdminCourseListView(generics.ListAPIView):
    """GET /api/admin/courses/?is_active=&search= — UC-25."""

    serializer_class = CourseSerializer
    permission_classes = [IsAdmin]

    def get_queryset(self):
        qs = Course.objects.all().select_related("professor").order_by("-created_at")
        is_active = self.request.query_params.get("is_active")
        if is_active in ("true", "false"):
            qs = qs.filter(is_active=is_active == "true")
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(
                Q(title__icontains=search) | Q(professor__username__icontains=search)
            )
        return qs


class AdminCourseSetActiveView(APIView):
    """POST /api/admin/courses/{id}/set-active/ {is_active: bool} — UC-25."""

    permission_classes = [IsAdmin]

    def post(self, request, pk):
        course = get_object_or_404(Course, pk=pk)
        is_active = request.data.get("is_active")
        if not isinstance(is_active, bool):
            return Response(
                {"detail": "is_active (true/false) is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        course.is_active = is_active
        course.save(update_fields=["is_active"])
        log_activity(
            request.user, "admin_course_set_active",
            f"Set course '{course.title}' active={is_active}",
        )
        return Response(CourseSerializer(course).data)


class AdminLogListView(generics.ListAPIView):
    """GET /api/admin/logs/?user=&action=&from=&to= — UC-26."""

    permission_classes = [IsAdmin]

    def get(self, request):
        qs = ActivityLog.objects.all().select_related("user")
        username = request.query_params.get("user")
        if username:
            qs = qs.filter(user__username__icontains=username)
        action = request.query_params.get("action")
        if action:
            qs = qs.filter(action__icontains=action)
        date_from = request.query_params.get("from")
        if date_from:
            parsed = parse_datetime(date_from)
            if parsed is not None:
                qs = qs.filter(created_at__gte=parsed)
        date_to = request.query_params.get("to")
        if date_to:
            parsed = parse_datetime(date_to)
            if parsed is not None:
                qs = qs.filter(created_at__lte=parsed)
        page = self.paginate_queryset(qs)
        data = [
            {
                "id": log.id,
                "user": log.user.username if log.user else None,
                "action": log.action,
                "details": log.details,
                "created_at": log.created_at,
            }
            for log in (page if page is not None else qs)
        ]
        if page is not None:
            return self.get_paginated_response(data)
        return Response(data)
