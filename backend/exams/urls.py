from django.urls import path

from .views import ExamViewSet, NotificationViewSet, push_subscribe, push_unsubscribe, vapid_public_key

exam_list = ExamViewSet.as_view({"get": "list", "post": "create"})
exam_detail = ExamViewSet.as_view(
    {"get": "retrieve", "put": "update", "patch": "partial_update", "delete": "destroy"}
)
exam_action = lambda action, methods: ExamViewSet.as_view({m: action for m in methods})

urlpatterns = [
    # Exams nested under a course.
    path("courses/<int:course_pk>/exams/", exam_list, name="course-exam-list"),
    # Single-exam routes.
    path("exams/<int:pk>/", exam_detail, name="exam-detail"),
    path("exams/<int:pk>/start/", exam_action("start", ["post"]), name="exam-start"),
    path("exams/<int:pk>/answer/", exam_action("answer", ["post"]), name="exam-answer"),
    path("exams/<int:pk>/submit/", exam_action("submit", ["post"]), name="exam-submit"),
    path("exams/<int:pk>/result/", exam_action("result", ["get"]), name="exam-result"),
    path("exams/<int:pk>/attempts/", exam_action("attempts", ["get"]), name="exam-attempts"),
    # Grading (pk is the attempt id).
    path("exams/attempts/<int:pk>/grade/", exam_action("grade_attempt", ["post"]), name="attempt-grade"),
    # Notifications (complementary, proposal 4.1).
    path("notifications/", NotificationViewSet.as_view({"get": "list"}), name="notification-list"),
    path("notifications/<int:pk>/read/", NotificationViewSet.as_view({"post": "mark_read"}), name="notification-read"),
    # Web Push subscriptions — system notifications for EXAM events only.
    path("push/vapid-key/", vapid_public_key, name="push-vapid-key"),
    path("push/subscribe/", push_subscribe, name="push-subscribe"),
    path("push/unsubscribe/", push_unsubscribe, name="push-unsubscribe"),
]
