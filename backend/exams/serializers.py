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
                  "available_from", "available_to",
                  "show_result", "is_published", "created_by", "created_at", "questions")
        read_only_fields = ("id", "course", "created_by", "created_at", "questions")

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        can_see_answers = (
            request is not None
            and request.user.is_authenticated
            and (
                request.user.role == "admin"
                or request.user.is_superuser
                or (
                    request.user.role == "professor"
                    and instance.course.professor_id == request.user.id
                )
            )
        )
        if not can_see_answers:
            # Students must never see the correct answers before (or during)
            # the exam; only the course professor (and the admin) may.
            for q in data.get("questions", []):
                q.pop("correct_option", None)
        return data


class ExamCreateSerializer(serializers.ModelSerializer):
    """Create/update an exam together with nested questions."""
    questions = QuestionSerializer(many=True, required=False)

    class Meta:
        model = Exam
        fields = ("id", "title", "description", "time_limit_minutes",
                  "available_from", "available_to",
                  "show_result", "is_published", "questions")
        read_only_fields = ("id",)

    def validate(self, data):
        available_from = data.get(
            "available_from",
            getattr(self.instance, "available_from", None) if self.instance else None,
        )
        available_to = data.get(
            "available_to",
            getattr(self.instance, "available_to", None) if self.instance else None,
        )
        if available_from and available_to and available_from >= available_to:
            raise serializers.ValidationError(
                "زمان شروع باید پیش از زمان پایان باشد."
            )
        return data

    def validate_questions(self, value):
        for q in value or []:
            qtype = q.get("qtype", "mcq")
            if qtype == "mcq":
                options = q.get("options")
                if not isinstance(options, list) or len(
                    [o for o in options if str(o).strip()]
                ) < 2:
                    raise serializers.ValidationError(
                        "هر پرسش چهارگزینه‌ای دست‌کم دو گزینه نیاز دارد."
                    )
                correct = q.get("correct_option")
                if (
                    correct is None
                    or isinstance(correct, bool)
                    or not isinstance(correct, int)
                    or not 0 <= correct < len(options)
                ):
                    raise serializers.ValidationError(
                        "گزینه صحیح باید شماره معتبر یکی از گزینه‌ها باشد."
                    )
            elif qtype == "descriptive":
                if q.get("options") or q.get("correct_option") is not None:
                    raise serializers.ValidationError(
                        "پرسش تشریحی نباید گزینه یا گزینه صحیح داشته باشد."
                    )
            else:
                raise serializers.ValidationError(f"نوع پرسش نامعتبر است: {qtype}.")
        return value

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
        if questions_data is not None and instance.attempts.exists():
            # Replacing the questions would cascade-delete students'
            # answers and grading history; refuse once anyone started.
            raise serializers.ValidationError(
                {"questions": "پس از شروع آزمون توسط دانشجویان، پرسش‌ها قابل تغییر نیستند."}
            )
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
