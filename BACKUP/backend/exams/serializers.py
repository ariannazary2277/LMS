from rest_framework import serializers

from accounts.serializers import UserSerializer
from .models import Answer, Exam, ExamAttempt, Notification, Question


class QuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Question
        fields = ("id", "text", "qtype", "options", "correct_option", "points")
        read_only_fields = ("id",)


class QuestionPublicSerializer(serializers.ModelSerializer):
    """Questions as seen by students: correct answer hidden."""

    class Meta:
        model = Question
        fields = ("id", "text", "qtype", "options", "points")
        read_only_fields = ("id",)


class ExamSerializer(serializers.ModelSerializer):
    questions = QuestionSerializer(many=True, read_only=True)
    created_by = UserSerializer(read_only=True)

    class Meta:
        model = Exam
        fields = ("id", "course", "title", "description", "time_limit_minutes",
                  "show_result", "is_published", "created_by", "created_at", "questions")
        read_only_fields = ("id", "course", "created_by", "created_at", "questions")


class ExamCreateSerializer(serializers.ModelSerializer):
    """Create/update an exam together with nested questions."""
    questions = QuestionSerializer(many=True, required=False)

    class Meta:
        model = Exam
        fields = ("id", "title", "description", "time_limit_minutes",
                  "show_result", "is_published", "questions")
        read_only_fields = ("id",)

    def _save_questions(self, exam, questions_data):
        for q in questions_data:
            Question.objects.create(exam=exam, **q)

    def create(self, validated_data):
        questions_data = validated_data.pop("questions", [])
        exam = Exam.objects.create(**validated_data)
        self._save_questions(exam, questions_data)
        return exam

    def update(self, instance, validated_data):
        questions_data = validated_data.pop("questions", None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if questions_data is not None:
            instance.questions.all().delete()
            self._save_questions(instance, questions_data)
        return instance


class AnswerSerializer(serializers.ModelSerializer):
    question = QuestionSerializer(read_only=True)

    class Meta:
        model = Answer
        fields = ("id", "question", "selected_option", "text", "score", "is_graded")
        read_only_fields = ("id", "question", "score", "is_graded")


class ExamAttemptSerializer(serializers.ModelSerializer):
    student = UserSerializer(read_only=True)
    answers = AnswerSerializer(many=True, read_only=True)
    deadline = serializers.DateTimeField(read_only=True)

    class Meta:
        model = ExamAttempt
        fields = ("id", "exam", "student", "started_at", "submitted_at", "status", "total_score", "deadline", "answers")
        read_only_fields = ("id", "exam", "student", "started_at", "submitted_at", "status", "total_score", "deadline", "answers")


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ("id", "title", "message", "link", "is_read", "created_at")
        read_only_fields = ("id", "title", "message", "link", "created_at")
