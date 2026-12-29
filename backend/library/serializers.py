from rest_framework import serializers

from accounts.serializers import UserSerializer
from courses.serializers import validate_uploaded_file
from .models import ModerationHistory, Resource, ResourceFile


class ModerationHistorySerializer(serializers.ModelSerializer):
    reviewed_by = UserSerializer(read_only=True)

    class Meta:
        model = ModerationHistory
        fields = ("id", "resource", "reviewed_by", "action", "reason", "created_at")
        read_only_fields = ("id", "resource", "reviewed_by", "created_at")


class ResourceFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResourceFile
        fields = ("id", "file", "file_name", "size", "is_primary")
        read_only_fields = ("id", "file_name", "size")


class ResourceSerializer(serializers.ModelSerializer):
    uploaded_by = UserSerializer(read_only=True)
    files = ResourceFileSerializer(many=True, read_only=True)
    file = serializers.FileField(write_only=True, required=False)

    class Meta:
        model = Resource
        fields = ("id", "title", "author", "category", "description", "uploaded_by", "status", "is_active", "created_at", "files", "file")
        # status and is_active are decided by the moderation flow (admin
        # approve/reject/deactivate), not by the uploader.
        read_only_fields = ("id", "uploaded_by", "status", "is_active", "created_at", "files")

    def validate_file(self, value):
        return validate_uploaded_file(value)

    def create(self, validated_data):
        uploaded = validated_data.pop("file", None)
        resource = super().create(validated_data)
        if uploaded is not None:
            ResourceFile.objects.create(resource=resource, file=uploaded, is_primary=True)
        return resource
