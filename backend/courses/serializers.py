from rest_framework import serializers

from accounts.serializers import UserSerializer
from .models import Attachment, Course, CourseMaterial, CourseMembership

ALLOWED_EXTENSIONS = {"pdf", "doc", "docx", "ppt", "pptx", "txt", "zip", "mp4", "jpg", "jpeg", "png"}
MAX_FILE_SIZE = 20 * 1024 * 1024  # 20 MB


def validate_uploaded_file(uploaded_file):
    ext = uploaded_file.name.rsplit(".", 1)[-1].lower() if "." in uploaded_file.name else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise serializers.ValidationError(
            f"نوع فایل «.{ext}» مجاز نیست. انواع مجاز: {', '.join(sorted(ALLOWED_EXTENSIONS))}."
        )
    if uploaded_file.size > MAX_FILE_SIZE:
        raise serializers.ValidationError("حجم فایل از حد مجاز ۲۰ مگابایت بیشتر است.")
    return uploaded_file


class CourseSerializer(serializers.ModelSerializer):
    professor = UserSerializer(read_only=True)

    class Meta:
        model = Course
        fields = ("id", "title", "description", "professor", "is_active", "created_at", "updated_at")
        read_only_fields = ("id", "professor", "created_at", "updated_at")


class CourseMembershipSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = CourseMembership
        fields = ("id", "user", "course", "status", "granted_directly", "requested_at", "decided_at", "reason")
        read_only_fields = ("id", "user", "course", "status", "granted_directly", "requested_at", "decided_at")


class AttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Attachment
        fields = ("id", "file", "original_name", "size", "uploaded_at")
        read_only_fields = ("id", "original_name", "size", "uploaded_at")


class CourseMaterialSerializer(serializers.ModelSerializer):
    attachments = AttachmentSerializer(many=True, read_only=True)
    created_by = UserSerializer(read_only=True)
    file = serializers.FileField(write_only=True, required=False)

    class Meta:
        model = CourseMaterial
        fields = ("id", "course", "title", "text", "status", "created_by", "created_at", "attachments", "file")
        read_only_fields = ("id", "course", "created_by", "created_at", "attachments")

    def validate_file(self, value):
        return validate_uploaded_file(value)

    def create(self, validated_data):
        uploaded = validated_data.pop("file", None)
        material = super().create(validated_data)
        if uploaded is not None:
            Attachment.objects.create(material=material, file=uploaded)
        return material

    def update(self, instance, validated_data):
        uploaded = validated_data.pop("file", None)
        material = super().update(instance, validated_data)
        if uploaded is not None:
            Attachment.objects.create(material=material, file=uploaded)
        return material
