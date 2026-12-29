-- ============================================================
-- داده‌های نمایشی (seed) — همه رمزها «123456» هستند.
-- هش‌ها bcrypt واقعی‌اند (bcryptjs با cost=10 تولید شده) و
-- با همان رمز در backend/src/auth.js قابل ورود هستند.
-- در محیط واقعی هرگز این فایل را با رمز پیش‌فرض اجرا نکنید.
-- ============================================================

INSERT INTO users (id, username, password_hash, full_name, email, role, student_number, teacher_code, status)
VALUES
  (1, 'admin',     '$2b$10$0h0Amizf0XKsgIjLhYQMsOWNj5s8grpRApXYjrpyYXMoEgo.cCkIO', 'مدیر سامانه',   'admin@example.com',     'admin',     NULL,     NULL,   'active'),
  (2, 'ostad1',    '$2b$10$p/6HG.2Xm0Q1nHj7Pf4UHu9PdJE2/R2cL1M1lLOVFM1Ttd6x64X.e', 'استاد نمونه',   'ostad1@example.com',    'professor', NULL,     'T-101', 'active'),
  (3, 'daneshjoo1','$2b$10$/1YIaZIGbh5rG1WWI03HLuoCr9bTyDS7vMAZOBQfY3IkMCZHLKWve', 'دانشجوی یک',   'daneshjoo1@example.com','student',   'S-1001', NULL,   'active'),
  (4, 'daneshjoo2','$2b$10$vfGGCFyVz1T5B/P1s2de7O30tf1Bal1cKlShsr2FA1PNm0ajrPFiC', 'دانشجوی دو',   'daneshjoo2@example.com','student',   'S-1002', NULL,   'active')
ON CONFLICT (id) DO NOTHING;
SELECT setval('users_id_seq', (SELECT MAX(id) FROM users));

INSERT INTO courses (id, title, description, schedule, owner_id, status)
VALUES
  (1, 'شبکه‌های کامپیوتری', 'مبانی شبکه، مدل OSI و TCP/IP، مسیریابی و سوئیچینگ', 'شنبه و دوشنبه ۱۰ تا ۱۲', 2, 'active'),
  (2, 'پایگاه داده', 'مدل رابطه‌ای، SQL و طراحی پایگاه داده', 'یکشنبه و سه‌شنبه ۸ تا ۱۰', 2, 'active')
ON CONFLICT (id) DO NOTHING;
SELECT setval('courses_id_seq', (SELECT MAX(id) FROM courses));

-- daneshjoo1 عضو تأییدشده دوره ۱ است؛ daneshjoo2 درخواستش در انتظار بررسی است.
INSERT INTO course_memberships (course_id, student_id, status, request_date, decision_date)
VALUES
  (1, 3, 'approved', now() - interval '5 days', now() - interval '4 days'),
  (1, 4, 'pending',  now() - interval '1 day',  NULL)
ON CONFLICT (course_id, student_id) DO NOTHING;

INSERT INTO course_materials (id, course_id, title, text, status, publish_date)
VALUES
  (1, 1, 'مبانی مدل OSI', 'در این مطلب لایه‌های هفت‌گانه مدل OSI و وظیفه هر لایه مرور می‌شود.', 'published', now() - interval '4 days'),
  (2, 1, 'آشنایی با TCP/IP', 'پیش‌نویس: مقایسه مدل TCP/IP با OSI و معرفی پروتکل‌های اصلی.', 'draft', NULL),
  (3, 2, 'معرفی مدل رابطه‌ای', 'جدول، کلید اصلی و کلید خارجی و ارتباط میان جدول‌ها.', 'published', now() - interval '3 days')
ON CONFLICT (id) DO NOTHING;
SELECT setval('course_materials_id_seq', (SELECT MAX(id) FROM course_materials));

-- یک منبع فعال و یک منبع در انتظار بررسی (برای نمایش نظارت مدیر).
INSERT INTO resources (id, title, description, category, sender_id, status, download_count)
VALUES
  (1, 'جزوه شبکه‌های کامپیوتری', 'جزوه خلاصه فصل‌های اول تا سوم درس شبکه', 'شبکه', 2, 'active', 3),
  (2, 'مقاله امنیت شبکه', 'مقاله‌ای درباره اصول امنیت در شبکه‌های محلی', 'امنیت', 3, 'pending', 0)
ON CONFLICT (id) DO NOTHING;
SELECT setval('resources_id_seq', (SELECT MAX(id) FROM resources));

-- آزمون میان‌ترم درس شبکه: ۲ سؤال چندگزینه‌ای (تصحیح خودکار) + ۱ تشریحی (تصحیح استاد).
INSERT INTO exams (id, course_id, title, description, start_at, end_at, duration_minutes, created_by)
VALUES
  (1, 1, 'آزمون میان‌ترم شبکه', 'آزمون میان‌ترم درس شبکه‌های کامپیوتری', now() - interval '1 day', now() + interval '7 days', 45, 2)
ON CONFLICT (id) DO NOTHING;
SELECT setval('exams_id_seq', (SELECT MAX(id) FROM exams));

INSERT INTO exam_questions (id, exam_id, type, text, options, correct_option, score, sort_order)
VALUES
  (1, 1, 'mcq', 'کدام لایه از مدل OSI وظیفه مسیریابی بسته‌ها را بر عهده دارد؟',
   '["لایه فیزیکی", "لایه شبکه", "لایه انتقال", "لایه کاربرد"]'::jsonb, 1, 5, 1),
  (2, 1, 'mcq', 'پورت پیش‌فرض پروتکل HTTP کدام است؟',
   '["80", "443", "21", "25"]'::jsonb, 0, 5, 2),
  (3, 1, 'descriptive', 'مدل OSI را نام ببرید و وظیفه هر لایه را در یک یا دو جمله توضیح دهید.', NULL, NULL, 10, 3)
ON CONFLICT (id) DO NOTHING;
SELECT setval('exam_questions_id_seq', (SELECT MAX(id) FROM exam_questions));

INSERT INTO activity_logs (user_id, type, details)
VALUES
  (2, 'course_created', 'دوره «شبکه‌های کامپیوتری» ایجاد شد'),
  (3, 'login', 'ورود دانشجو به سامانه'),
  (3, 'resource_submitted', 'منبع «مقاله امنیت شبکه» ارسال شد و در انتظار بررسی قرار گرفت');
