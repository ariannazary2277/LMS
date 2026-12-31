"""Course / membership / material views (proposal 3.2, 3.3, 5.2, 5.3)."""
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.notifications import notify_users
from core.permissions import IsCourseMemberOrProfessor, IsProfessor, user_can_access_course
from .models import Attachment, Course, CourseMaterial, CourseMembership
from .serializers import (
    CourseMaterialSerializer,
    CourseMembershipSerializer,
    CourseSerializer,
)

User = get_user_model()


def _get_course_or_404(pk):
    return get_object_or_404(Course, pk=pk)


def _require_owner_professor(request, course):
    if request.user.role != "professor" or course.professor_id != request.user.id:
        raise PermissionDenied("Only the course professor may do this.")


def _require_owner_professor_or_admin(request, course):
    """Owner professor or a system admin may edit/delete course content.

    Admins oversee every course, so they must be able to remove a
    material without being the course professor; other professors and
    students still get 403. Creating materials stays owner-only
    (see MaterialViewSet.perform_create).
    """
    if request.user.role == "admin" or request.user.is_superuser:
        return
    _require_owner_professor(request, course)


class CourseViewSet(viewsets.ModelViewSet):
    serializer_class = CourseSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = Course.objects.filter(is_active=True).select_related("professor")
        if user.role == "professor":
            return qs.filter(professor=user)
        if user.role == "admin" or user.is_superuser:
            # Admins oversee every course: they see all active courses
            # in the main list and never need to request access.
            return qs
        # Students and guests see only courses with an approved membership.
        return qs.filter(memberships__user=user, memberships__status="approved").distinct()

    def get_object(self):
        # Retrieve must enforce access even for courses outside the list
        # queryset (so a non-member gets 403, not a misleading 404, and
        # a professor cannot touch another professor's course).
        course = _get_course_or_404(self.kwargs["pk"])
        if self.action == "retrieve" and not course.is_active:
            # Deactivated courses are hidden from members (404, like the
            # list); only the owner professor and admins may still open
            # one, e.g. to inspect or reactivate it.
            user = self.request.user
            if course.professor_id != user.id and user.role != "admin" \
                    and not user.is_superuser:
                raise NotFound("Course not found.")
        if self.action in ("update", "partial_update", "destroy"):
            _require_owner_professor(self.request, course)
        elif not user_can_access_course(self.request.user, course):
            raise PermissionDenied("You do not have access to this course.")
        return course

    def perform_create(self, serializer):
        if self.request.user.role != "professor":
            raise PermissionDenied("Only professors may create courses.")
        serializer.save(professor=self.request.user)

    @action(detail=False, methods=["get"], url_path="discoverable")
    def discoverable(self, request):
        """GET /api/courses/discoverable/ — active courses the user has
        no approved membership in (UC-10/UC-14): students and guests need
        to see a course before they can request access to it."""
        user = request.user
        if user.role == "admin" or user.is_superuser:
            # Admins already see every course in the main list.
            qs = Course.objects.none()
        else:
            qs = (
                Course.objects.filter(is_active=True)
                .exclude(memberships__user=user, memberships__status="approved")
                .exclude(professor=user)
                .select_related("professor")
                .distinct()
            )
        page = self.paginate_queryset(qs)
        if page is not None:
            return self.get_paginated_response(CourseSerializer(page, many=True).data)
        return Response(CourseSerializer(qs, many=True).data)

    def destroy(self, request, *args, **kwargs):
        # DELETE deactivates instead of hard-deleting.
        course = self.get_object()
        course.is_active = False
        course.save(update_fields=["is_active"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    # --- Membership actions -------------------------------------------------
    @action(detail=True, methods=["post"], url_path="request-access")
    def request_access(self, request, pk=None):
        course = _get_course_or_404(pk)
        if not course.is_active:
            # UC-11 (tex): the course must be accessible to request access;
            # a deactivated course is no longer open for new requests.
            return Response({"detail": "This course is not active."}, status=status.HTTP_400_BAD_REQUEST)
        if course.professor_id == request.user.id:
            return Response({"detail": "You are the professor of this course."}, status=status.HTTP_400_BAD_REQUEST)
        if request.user.role == "admin" or request.user.is_superuser:
            return Response({"detail": "Admins already have access to all courses."}, status=status.HTTP_400_BAD_REQUEST)
        membership, created = CourseMembership.objects.get_or_create(
            user=request.user, course=course,
            defaults={"status": CourseMembership.Status.PENDING},
        )
        if not created and membership.status == "approved":
            return Response({"detail": "You already have access to this course."}, status=status.HTTP_400_BAD_REQUEST)
        if not created and membership.status == "pending":
            return Response({"detail": "Your request is already pending."}, status=status.HTTP_400_BAD_REQUEST)
        if not created:  # was rejected: reopen as a new pending request
            membership.status = CourseMembership.Status.PENDING
            membership.decided_at = None
            membership.save(update_fields=["status", "decided_at"])
        notify_users([course.professor], "درخواست دسترسی به کورس",
                     f"{request.user.username} requested access to {course.title}.",
                     link=f"/courses/{course.id}")
        return Response(CourseMembershipSerializer(membership).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"], url_path="requests")
    def list_requests(self, request, pk=None):
        course = _get_course_or_404(pk)
        _require_owner_professor(request, course)
        qs = course.memberships.all().order_by("-requested_at")
        page = self.paginate_queryset(qs)
        if page is not None:
            return self.get_paginated_response(CourseMembershipSerializer(page, many=True).data)
        return Response(CourseMembershipSerializer(qs, many=True).data)

    @action(detail=True, methods=["post"], url_path="grant")
    def grant(self, request, pk=None):
        """Direct grant for a guest (or any) student: POST {user_id}."""
        course = _get_course_or_404(pk)
        _require_owner_professor(request, course)
        user_id = request.data.get("user_id")
        if not user_id:
            return Response({"detail": "user_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        target = get_object_or_404(User, pk=user_id)
        membership, _ = CourseMembership.objects.update_or_create(
            user=target, course=course,
            defaults={"status": CourseMembership.Status.APPROVED,
                      "granted_directly": True, "decided_at": timezone.now()},
        )
        notify_users([target], "دسترسی به کورس",
                     f"You were granted access to {course.title}.",
                     link=f"/courses/{course.id}")
        return Response(CourseMembershipSerializer(membership).data, status=status.HTTP_201_CREATED)


class MembershipViewSet(viewsets.ViewSet):
    """Approve / reject a membership request.

    Routes (registered explicitly in courses/urls.py):
    POST /api/courses/{course_pk}/requests/{pk}/approve/
    POST /api/courses/{course_pk}/requests/{pk}/reject/
    """
    permission_classes = [IsAuthenticated]

    def _get_membership(self, course_pk, pk):
        course = _get_course_or_404(course_pk)
        _require_owner_professor(self.request, course)
        return get_object_or_404(CourseMembership, pk=pk, course=course)

    def approve(self, request, course_pk=None, pk=None):
        membership = self._get_membership(course_pk, pk)
        if membership.status != CourseMembership.Status.PENDING:
            # UC-13 (tex): only a pending request may be decided; a second
            # decision is rejected, like the admin registration decisions.
            return Response({"detail": "This request has already been decided."}, status=status.HTTP_400_BAD_REQUEST)
        membership.status = CourseMembership.Status.APPROVED
        membership.decided_at = timezone.now()
        membership.save(update_fields=["status", "decided_at"])
        notify_users([membership.user], "درخواست دسترسی تایید شد",
                     f"Your access request for {membership.course.title} was approved.",
                     link=f"/courses/{membership.course.id}")
        return Response(CourseMembershipSerializer(membership).data)

    def reject(self, request, course_pk=None, pk=None):
        membership = self._get_membership(course_pk, pk)
        if membership.status != CourseMembership.Status.PENDING:
            return Response({"detail": "This request has already been decided."}, status=status.HTTP_400_BAD_REQUEST)
        membership.status = CourseMembership.Status.REJECTED
        membership.reason = request.data.get("reason", "")
        membership.decided_at = timezone.now()
        membership.save(update_fields=["status", "reason", "decided_at"])
        message = f"Your access request for {membership.course.title} was rejected."
        if membership.reason:
            message += f" Reason: {membership.reason}"
        notify_users([membership.user], "درخواست دسترسی رد شد",
                     message,
                     link=f"/courses/{membership.course.id}")
        return Response(CourseMembershipSerializer(membership).data)


class MaterialViewSet(viewsets.ModelViewSet):
    """Materials nested under a course: /api/courses/{course_pk}/materials/"""

    serializer_class = CourseMaterialSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def _course(self):
        return _get_course_or_404(self.kwargs["course_pk"])

    def get_queryset(self):
        course = self._course()
        if not user_can_access_course(self.request.user, course):
            raise PermissionDenied("You do not have access to this course.")
        qs = CourseMaterial.objects.filter(course=course).select_related("created_by")
        if self.request.user.role == "admin" or self.request.user.is_superuser:
            return qs
        if self.request.user.role != "professor" or course.professor_id != self.request.user.id:
            qs = qs.filter(status=CourseMaterial.Status.PUBLISHED)
        return qs

    def get_object(self):
        course = self._course()
        if not user_can_access_course(self.request.user, course):
            raise PermissionDenied("You do not have access to this course.")
        material = get_object_or_404(CourseMaterial, pk=self.kwargs["pk"], course=course)
        if (material.status == CourseMaterial.Status.DRAFT
                and course.professor_id != self.request.user.id
                and self.request.user.role != "admin"
                and not self.request.user.is_superuser):
            raise PermissionDenied("This material is not published yet.")
        return material

    def perform_create(self, serializer):
        course = self._course()
        _require_owner_professor(self.request, course)
        material = serializer.save(course=course, created_by=self.request.user)
        # Notify approved members about the new material (complementary, 4.1).
        members = User.objects.filter(
            course_memberships__course=course,
            course_memberships__status="approved",
        ).distinct()
        notify_users(list(members), "محتوای جدید در کورس",
                     f"New material '{material.title}' was added to {course.title}.",
                     link=f"/courses/{course.id}")

    def perform_update(self, serializer):
        _require_owner_professor_or_admin(self.request, self.get_object().course)
        serializer.save()

    def perform_destroy(self, instance):
        _require_owner_professor_or_admin(self.request, instance.course)
        instance.delete()

    @action(detail=True, methods=["get"], url_path="download")
    def download(self, request, course_pk=None, pk=None):
        material = self.get_object()
        attachment = material.attachments.order_by("-uploaded_at").first()
        if attachment is None or not attachment.file:
            return Response({"detail": "No file attached to this material."}, status=status.HTTP_404_NOT_FOUND)
        try:
            file_handle = attachment.file.open("rb")
        except FileNotFoundError:
            return Response({"detail": "The attached file is missing from storage."}, status=status.HTTP_404_NOT_FOUND)
        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=attachment.original_name or attachment.file.name,
        )
