from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)

    class Meta:
        model = User
        fields = (
            "id", "username", "password", "full_name", "email",
            "role", "student_number", "teacher_code",
        )
        read_only_fields = ("id",)

    def validate_role(self, value):
        if value not in dict(User.Role.choices):
            raise serializers.ValidationError("نقش نامعتبر است.")
        if value == User.Role.ADMIN:
            # Nobody may self-register as system admin (UC-24).
            raise serializers.ValidationError("ثبت‌نام به‌عنوان مدیر سامانه امکان‌پذیر نیست.")
        return value

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)  # Django built-in hashing, never plaintext
        if getattr(settings, "ADMIN_APPROVAL_REQUIRED", False):
            # UC-06/UC-07: wait for an admin decision before activation.
            user.approval_status = User.ApprovalStatus.PENDING
            user.is_active = False
        user.save()
        return user


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id", "username", "full_name", "email", "role",
            "student_number", "teacher_code", "is_active",
            "approval_status", "date_joined",
        )
        read_only_fields = ("id", "is_active", "approval_status", "date_joined")


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("full_name", "email", "student_number", "teacher_code")
        extra_kwargs = {"email": {"required": False}}


class PasswordResetRequestSerializer(serializers.Serializer):
    username = serializers.CharField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    username = serializers.CharField()
    code = serializers.CharField(max_length=6)
    new_password = serializers.CharField(write_only=True, min_length=6)

    def validate_new_password(self, value):
        validate_password(value)
        return value
