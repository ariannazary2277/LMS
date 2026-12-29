"""Seed demo data: ``python manage.py seed_demo``.

Creates superuser ``admin`` and demo users ostad1 (professor),
daneshjoo1 (student), mehman1 (guest), all password ``123456``,
plus 2 courses, materials, library resources and 1 exam with
2 MCQ + 1 descriptive question. Idempotent (get_or_create).
"""
from django.core.management.base import BaseCommand
from django.db import transaction


class Command(BaseCommand):
    help = "Create demo users, courses, materials, resources and an exam."

    @transaction.atomic
    def handle(self, *args, **options):
        from accounts.models import User
        from courses.models import Course, CourseMaterial, CourseMembership
        from exams.models import Exam, Question
        from library.models import Resource

        def get_user(username, password, role, full_name, **extra):
            user, created = User.objects.get_or_create(
                username=username,
                defaults={"role": role, "full_name": full_name, **extra},
            )
            if created:
                user.set_password(password)
                user.save()
            return user

        admin, _ = User.objects.get_or_create(
            username="admin",
            defaults={"is_staff": True, "is_superuser": True, "full_name": "Admin", "role": "admin"},
        )
        if not admin.check_password("123456"):
            admin.set_password("123456")
        admin.is_staff = True
        admin.is_superuser = True
        admin.role = "admin"
        admin.approval_status = "approved"
        admin.save()

        ostad = get_user("ostad1", "123456", "professor", "استاد یک", teacher_code="T001")
        daneshjoo = get_user("daneshjoo1", "123456", "student", "دانشجو یک", student_number="S001")
        mehman = get_user("mehman1", "123456", "guest", "مهمان یک", student_number="G001")
        # Demo data for the admin panel (UC-06/UC-22): one pending
        # registration and one pending resource awaiting moderation.
        pending_user, created = User.objects.get_or_create(
            username="pending1",
            defaults={"role": "student", "full_name": "دانشجو در انتظار تأیید",
                      "student_number": "S002", "approval_status": "pending",
                      "is_active": False},
        )
        if created:
            pending_user.set_password("123456")
            pending_user.save()

        course1, _ = Course.objects.get_or_create(
            title="شبکه‌های کامپیوتری",
            defaults={"description": "مبانی شبکه‌های کامپیوتری", "professor": ostad},
        )
        course2, _ = Course.objects.get_or_create(
            title="مهندسی نرم‌افزار",
            defaults={"description": "تحلیل و طراحی نرم‌افزار", "professor": ostad},
        )
        for course in (course1, course2):
            CourseMembership.objects.get_or_create(
                user=daneshjoo, course=course, defaults={"status": "approved"}
            )
        CourseMembership.objects.get_or_create(
            user=mehman, course=course1,
            defaults={"status": "approved", "granted_directly": True},
        )
        CourseMaterial.objects.get_or_create(
            course=course1, title="جزوه فصل اول",
            defaults={"text": "مقدمه‌ای بر شبکه‌ها", "status": "published", "created_by": ostad},
        )
        CourseMaterial.objects.get_or_create(
            course=course2, title="اسلایدهای درس اول",
            defaults={"text": "چرخه حیات نرم‌افزار", "status": "published", "created_by": ostad},
        )
        Resource.objects.get_or_create(
            title="Computer Networking: A Top-Down Approach",
            defaults={"author": "Kurose & Ross", "category": "book",
                      "description": "مرجع شبکه‌های کامپیوتری", "uploaded_by": ostad},
        )
        Resource.objects.get_or_create(
            title="جزوه مهندسی نرم‌افزار",
            defaults={"author": "استاد یک", "category": "notes",
                      "description": "جزوه درس مهندسی نرم‌افزار", "uploaded_by": ostad},
        )
        Resource.objects.get_or_create(
            title="مقاله تازه درباره شبکه‌های بی‌سیم",
            defaults={"author": "استاد یک", "category": "article",
                      "description": "منبع در انتظار بررسی مدیر", "uploaded_by": ostad,
                      "status": "pending"},
        )
        exam, _ = Exam.objects.get_or_create(
            course=course1, title="آزمون میان‌ترم شبکه",
            defaults={"description": "آزمون میان‌ترم", "time_limit_minutes": 60,
                      "is_published": True, "created_by": ostad},
        )
        Question.objects.get_or_create(
            exam=exam, text="کدام لایه مدل OSI وظیفه مسیریابی را دارد؟",
            defaults={"qtype": "mcq", "options": ["فیزیکی", "شبکه", "انتقال", "کاربرد"],
                      "correct_option": 1, "points": 2},
        )
        Question.objects.get_or_create(
            exam=exam, text="پروتکل TCP چه نوع پروتکلی است؟",
            defaults={"qtype": "mcq", "options": ["بدون اتصال", "اتصال‌گرا", "پخشی", "چندپخشی"],
                      "correct_option": 1, "points": 2},
        )
        Question.objects.get_or_create(
            exam=exam, text="تفاوت TCP و UDP را توضیح دهید.",
            defaults={"qtype": "descriptive", "options": None, "points": 4},
        )
        self.stdout.write(self.style.SUCCESS("Demo data seeded."))
