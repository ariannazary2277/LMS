-- ============================================================
-- سامانه مدیریت آموزش و کتابخانه مجازی — طرح پایگاه داده
-- PostgreSQL 16 — برگرفته از دیاگرام کلاس (class_diagram_fa)
-- ============================================================

-- کاربران (کلاس کاربر؛ نقش‌ها: دانشجو / استاد / مدیر سامانه)
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,          -- نام کاربری یکتا
  password_hash VARCHAR(100) NOT NULL,                 -- هش bcrypt؛ هرگز متن آشکار
  full_name     VARCHAR(100) NOT NULL,                 -- نام کامل
  email         VARCHAR(150) NOT NULL UNIQUE,
  role          VARCHAR(20)  NOT NULL DEFAULT 'student'
                CHECK (role IN ('student', 'professor', 'admin')),
  student_number VARCHAR(30),                          -- ویژه دانشجو
  teacher_code   VARCHAR(30),                          -- ویژه استاد (کد استادی)
  status        VARCHAR(20)  NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'inactive')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE users IS 'کاربران سامانه: دانشجو، استاد، مدیر سامانه';
COMMENT ON COLUMN users.password_hash IS 'هش bcrypt رمز عبور؛ رمز هرگز به‌صورت متن آشکار ذخیره نمی‌شود';

-- کد بازیابی رمز (کلاس کد بازیابی رمز؛ اعتبار محدود، یک‌بارمصرف)
CREATE TABLE IF NOT EXISTS reset_codes (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code       VARCHAR(10) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_reset_codes_user ON reset_codes(user_id);

-- دوره‌ها (کلاس دوره؛ مالک = استاد سازنده)
CREATE TABLE IF NOT EXISTS courses (
  id          SERIAL PRIMARY KEY,
  title       VARCHAR(200) NOT NULL,
  description TEXT,
  schedule    VARCHAR(200),                             -- زمان‌بندی (مثلاً شنبه و دوشنبه ۱۰ تا ۱۲)
  owner_id    INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status      VARCHAR(20) NOT NULL DEFAULT 'active'
              CHECK (status IN ('active', 'inactive')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE courses IS 'دوره‌های آموزشی؛ هر دوره یک مالک (استاد) دارد';
CREATE INDEX IF NOT EXISTS ix_courses_owner ON courses(owner_id);

-- عضویت در دوره (کلاس عضویت در دوره)
-- قید دیاگرام کلاس: هر دانشجو برای هر دوره فقط یک درخواست فعال دارد.
CREATE TABLE IF NOT EXISTS course_memberships (
  id           SERIAL PRIMARY KEY,
  course_id    INT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id   INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       VARCHAR(20) NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'approved', 'rejected')),
  reason       TEXT,                                     -- دلیل رد (در صورت ثبت)
  request_date TIMESTAMPTZ NOT NULL DEFAULT now(),       -- تاریخ درخواست
  decision_date TIMESTAMPTZ                             -- تاریخ تصمیم
);
-- توجه: قید یکتایی سراسری روی (course_id, student_id) گذاشته نشده است تا
-- پس از رد یک درخواست، دانشجو بتواند دوباره درخواست بدهد (UC-11).
-- فقط یک درخواست فعال (در انتظار یا تأییدشده) برای هر دانشجو در هر دوره مجاز است:
CREATE UNIQUE INDEX IF NOT EXISTS ux_membership_one_active
  ON course_memberships (course_id, student_id)
  WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS ix_memberships_student ON course_memberships(student_id);

-- مطالب آموزشی (کلاس مطلب آموزشی؛ پیش‌نویس / منتشرشده)
CREATE TABLE IF NOT EXISTS course_materials (
  id           SERIAL PRIMARY KEY,
  course_id    INT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title        VARCHAR(200) NOT NULL,
  text         TEXT NOT NULL,
  status       VARCHAR(20) NOT NULL DEFAULT 'draft'
               CHECK (status IN ('draft', 'published')),
  publish_date TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_materials_course ON course_materials(course_id);

-- فایل پیوست مطلب آموزشی (کلاس فایل پیوست)
CREATE TABLE IF NOT EXISTS material_attachments (
  id          SERIAL PRIMARY KEY,
  material_id INT NOT NULL REFERENCES course_materials(id) ON DELETE CASCADE,
  file_name   VARCHAR(255) NOT NULL,
  file_path   VARCHAR(500) NOT NULL,                    -- مسیر روی سرور ذخیره‌سازی فایل
  file_type   VARCHAR(100),
  size_bytes  BIGINT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- منابع کتابخانه مجازی (کلاس منبع آموزشی)
CREATE TABLE IF NOT EXISTS resources (
  id             SERIAL PRIMARY KEY,
  title          VARCHAR(200) NOT NULL,
  description    TEXT,
  category       VARCHAR(100) NOT NULL DEFAULT 'عمومی',
  sender_id      INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status         VARCHAR(20) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'active', 'inactive')),
  download_count INT NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE resources IS 'منابع کتابخانه مجازی؛ پیش‌فرض در انتظار بررسی مدیر قرار می‌گیرند';
CREATE INDEX IF NOT EXISTS ix_resources_status ON resources(status);
CREATE INDEX IF NOT EXISTS ix_resources_category ON resources(category);
CREATE INDEX IF NOT EXISTS ix_resources_title ON resources USING gin (to_tsvector('simple', title));

-- فایل منبع (کلاس فایل منبع)
CREATE TABLE IF NOT EXISTS resource_files (
  id          SERIAL PRIMARY KEY,
  resource_id INT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  file_name   VARCHAR(255) NOT NULL,
  file_path   VARCHAR(500) NOT NULL,
  file_type   VARCHAR(100),
  size_bytes  BIGINT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- سابقه نظارت (کلاس سابقه نظارت؛ هر تصمیم مدیر روی یک منبع)
CREATE TABLE IF NOT EXISTS moderation_history (
  id          SERIAL PRIMARY KEY,
  resource_id INT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  admin_id    INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action      VARCHAR(20) NOT NULL
              CHECK (action IN ('approve', 'reject', 'deactivate', 'reactivate')),
  reason      TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_moderation_resource ON moderation_history(resource_id);

-- آزمون‌ها (ماژول آزمون — برگرفته از دیاگرام توالی آزمون؛ در UC-01 تا UC-26 نبود)
CREATE TABLE IF NOT EXISTS exams (
  id               SERIAL PRIMARY KEY,
  course_id        INT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title            VARCHAR(200) NOT NULL,
  description      TEXT,
  start_at         TIMESTAMPTZ NOT NULL,                -- آغاز بازه آزمون
  end_at           TIMESTAMPTZ NOT NULL,                -- پایان بازه آزمون
  duration_minutes INT NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  created_by       INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_at > start_at)
);

-- سؤال‌های آزمون (چندگزینه‌ای با تصحیح خودکار + تشریحی با تصحیح استاد)
CREATE TABLE IF NOT EXISTS exam_questions (
  id             SERIAL PRIMARY KEY,
  exam_id        INT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  type           VARCHAR(20) NOT NULL DEFAULT 'mcq'
                 CHECK (type IN ('mcq', 'descriptive')),
  text           TEXT NOT NULL,
  options        JSONB,                                  -- گزینه‌ها (فقط چندگزینه‌ای)
  correct_option INT,                                    -- اندیس گزینه درست (فقط چندگزینه‌ای)
  score          NUMERIC(6,2) NOT NULL DEFAULT 1 CHECK (score > 0),
  sort_order     INT NOT NULL DEFAULT 0
);

-- شرکت در آزمون (یک تلاش برای هر دانشجو در هر آزمون)
CREATE TABLE IF NOT EXISTS exam_attempts (
  id          SERIAL PRIMARY KEY,
  exam_id     INT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deadline_at TIMESTAMPTZ NOT NULL,                     -- مهلت = شروع + مدت آزمون
  submitted_at TIMESTAMPTZ,
  status      VARCHAR(20) NOT NULL DEFAULT 'in_progress'
              CHECK (status IN ('in_progress', 'submitted', 'waiting_grading', 'graded')),
  mcq_score   NUMERIC(6,2) NOT NULL DEFAULT 0,
  score       NUMERIC(6,2),                             -- نمره نهایی؛ تا تصحیح تشریحی خالی است
  UNIQUE (exam_id, student_id)
);
CREATE INDEX IF NOT EXISTS ix_attempts_student ON exam_attempts(student_id);

-- پاسخ‌های آزمون
CREATE TABLE IF NOT EXISTS exam_answers (
  id              SERIAL PRIMARY KEY,
  attempt_id      INT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
  question_id     INT NOT NULL REFERENCES exam_questions(id) ON DELETE CASCADE,
  selected_option INT,                                   -- پاسخ چندگزینه‌ای
  answer_text     TEXT,                                  -- پاسخ تشریحی
  score           NUMERIC(6,2),                         -- نمره این پاسخ (تشریحی را استاد می‌دهد)
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);

-- گزارش فعالیت (کلاس گزارش فعالیت؛ UC-26)
CREATE TABLE IF NOT EXISTS activity_logs (
  id          SERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  type        VARCHAR(100) NOT NULL,                    -- نوع فعالیت (login, register, ...)
  details     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_logs_user ON activity_logs(user_id);
CREATE INDEX IF NOT EXISTS ix_logs_created ON activity_logs(created_at);
CREATE INDEX IF NOT EXISTS ix_logs_type ON activity_logs(type);
