"""Auth endpoints (proposal 3.1 / 5.1)."""
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .models import ResetCode
from .serializers import (
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    ProfileSerializer,
    RegisterSerializer,
    UserSerializer,
)
from core.activity import log_activity

User = get_user_model()

# Email is considered "configured" only when a real SMTP host is set.
EMAIL_CONFIGURED = bool(getattr(settings, "EMAIL_HOST", ""))


class RegisterView(generics.CreateAPIView):
    """POST /api/auth/register/ -> 201 {user}"""

    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def perform_create(self, serializer):
        user = serializer.save()
        log_activity(user, "register", f"New {user.role} account: {user.username}")


class LoginView(TokenObtainPairView):
    """POST /api/auth/login/ -> {access, refresh, user}."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == status.HTTP_200_OK:
            username = request.data.get("username")
            try:
                user = User.objects.get(username=username)
            except User.DoesNotExist:
                user = None
            if user is not None:
                response.data["user"] = UserSerializer(user).data
                log_activity(user, "login", f"User logged in: {user.username}")
        return response


class RefreshView(TokenRefreshView):
    """POST /api/auth/token/refresh/ -> {access} (rotated refresh if set)."""

    permission_classes = [permissions.AllowAny]


class MeView(generics.RetrieveAPIView):
    """GET /api/auth/me/"""

    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class ProfileUpdateView(generics.UpdateAPIView):
    """PUT /api/auth/profile/ (also accepts PATCH)."""

    serializer_class = ProfileSerializer

    def get_object(self):
        return self.request.user


class PasswordResetRequestView(APIView):
    """POST /api/auth/password-reset/request/ {username} -> {detail, demo_code?}

    Creates a 6-digit code valid for 15 minutes. The response includes
    ``demo_code`` ONLY when email is not configured (no SMTP host in
    settings) — this is a development/demo convenience so the flow can be
    exercised without an SMTP server. In production (email configured) the
    code is sent by e-mail and never returned in the response.
    """

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        username = serializer.validated_data["username"]
        try:
            user = User.objects.get(username=username)
        except User.DoesNotExist:
            # Do not reveal whether the username exists.
            return Response({"detail": "اگر نام کاربری وجود داشته باشد، کد بازیابی صادر شد."})
        code_obj = ResetCode.create_for_user(user)
        if EMAIL_CONFIGURED:
            # Production path: send by e-mail (console backend in dev).
            from django.core.mail import send_mail

            send_mail(
                "کد بازیابی رمز عبور سامانه آموزش",
                f"کد بازیابی رمز عبور شما: {code_obj.code}\n"
                "این کد ۱۵ دقیقه معتبر است.",
                settings.DEFAULT_FROM_EMAIL,
                [user.email] if user.email else [],
                fail_silently=True,
            )
            return Response({"detail": "اگر نام کاربری وجود داشته باشد، کد بازیابی ارسال شد."})
        return Response(
            {
                "detail": "کد بازیابی ایجاد شد.",
                "demo_code": code_obj.code,
            }
        )


class PasswordResetConfirmView(APIView):
    """POST /api/auth/password-reset/confirm/ {username, code, new_password}"""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            user = User.objects.get(username=data["username"])
        except User.DoesNotExist:
            return Response({"detail": "نام کاربری یا کد نامعتبر است."}, status=status.HTTP_400_BAD_REQUEST)
        code_obj = (
            ResetCode.objects.filter(user=user, code=data["code"], used=False)
            .order_by("-created_at")
            .first()
        )
        if code_obj is None or not code_obj.is_valid():
            return Response({"detail": "کد نامعتبر است یا منقضی شده است."}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(data["new_password"])
        user.save()
        code_obj.used = True
        code_obj.save(update_fields=["used"])
        return Response({"detail": "رمز عبور تغییر کرد."})


class LogoutView(APIView):
    """POST /api/auth/logout/ {refresh} — blacklists the refresh token."""

    def post(self, request):
        refresh = request.data.get("refresh")
        if not refresh:
            return Response({"detail": "توکن تازه‌سازی الزامی است."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            token = RefreshToken(refresh)
            token.blacklist()
        except Exception:
            return Response({"detail": "توکن تازه‌سازی نامعتبر است."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"detail": "از حساب خارج شدید."}, status=status.HTTP_205_RESET_CONTENT)
