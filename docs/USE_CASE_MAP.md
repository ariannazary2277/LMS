# نگاشت موارد کاربرد (Use Cases) به پیاده‌سازی

مبنای این جدول: `use_case_specifications.tex` (UC-01 تا UC-26) و دیاگرام
توالی آزمون (`sequence_exam_fa.png`).

> **نکته مهم — UC-06 و UC-07:** در مشخصات آمده است که ثبت‌نام استاد و
> دانشجو در سیاست فعلی آزاد است و نیاز به تأیید مدیر ندارد؛ UC-06/UC-07
> فقط وقتی کاربرد دارند که سیاست تأیید مدیر فعال باشد. در این پیاده‌سازی
> پیش‌فرض ثبت‌نام آزاد است (`ADMIN_APPROVAL_REQUIRED=false`). اگر این
> متغیر محیطی `true` شود، حساب‌های جدید غیرفعال ساخته می‌شوند و مدیر از
> مسیر `PUT /api/admin/users/:id/status` آن‌ها را فعال (تأیید) یا غیرفعال
> (رد) می‌کند؛ یعنی همان UC-06/UC-07 با همان معنای مشخصات.

| مورد کاربرد | API | صفحه فرانت‌اند | جدول‌ها |
|---|---|---|---|
| UC-01 ثبت‌نام | `POST /api/auth/register` | فرم ثبت‌نام در `#/login` | `users` |
| UC-02 ورود | `POST /api/auth/login` | فرم ورود در `#/login` | `users`, `activity_logs` |
| UC-03 بازیابی رمز عبور | `POST /api/auth/forgot` ، `POST /api/auth/reset` | «رمز را فراموش کرده‌ام» در `#/login` | `reset_codes`, `users` |
| UC-04 مدیریت پروفایل | `GET /api/auth/me` ، `PUT /api/auth/profile` | `#/profile` | `users` |
| UC-05 مشاهده داشبورد | `GET /api/courses` (+ درخواست‌ها و منابع) | `#/dashboard` | `courses`, `course_memberships`, `resources` |
| UC-06 تأیید درخواست ثبت‌نام | `PUT /api/admin/users/:id/status` (فعال کردن) — فقط وقتی سیاست تأیید فعال است | `#/admin` ← کاربران | `users`, `activity_logs` |
| UC-07 رد درخواست ثبت‌نام | `PUT /api/admin/users/:id/status` (غیرفعال کردن) — فقط وقتی سیاست تأیید فعال است | `#/admin` ← کاربران | `users`, `activity_logs` |
| UC-08 ایجاد دوره | `POST /api/courses` | `#/courses` (استاد) | `courses` |
| UC-09 ویرایش دوره | `PUT /api/courses/:id` | جزئیات دوره (استاد مالک) | `courses` |
| UC-10 حذف دوره | `DELETE /api/courses/:id` — اگر عضو دارد، غیرفعال می‌شود | جزئیات دوره (استاد مالک) | `courses` |
| UC-11 درخواست عضویت | `POST /api/courses/:id/join` | `#/course/:id` (دانشجو) | `course_memberships` |
| UC-12 مشاهده درخواست‌های عضویت | `GET /api/courses/:id/requests` | `#/course/:id` (استاد مالک) | `course_memberships`, `users` |
| UC-13 تأیید درخواست عضویت | `POST /api/courses/:id/requests/:reqId/approve` | `#/course/:id` (استاد مالک) | `course_memberships` |
| UC-14 رد درخواست عضویت | `POST /api/courses/:id/requests/:reqId/reject` | `#/course/:id` (استاد مالک) | `course_memberships` |
| UC-15 مشاهده مطالب دوره | `GET /api/courses/:id/materials` (فقط اعضای تأییدشده) | `#/course/:id` | `course_materials`, `material_attachments` |
| UC-16 انتشار مطلب آموزشی | `POST /api/courses/:id/materials` (پیش‌نویس/منتشرشده + فایل پیوست) | `#/course/:id` (استاد مالک) | `course_materials`, `material_attachments` |
| UC-17 مدیریت مطالب آموزشی | `PUT/DELETE /api/courses/:id/materials/:materialId` | `#/course/:id` (استاد مالک) | `course_materials` |
| UC-18 ارسال منبع | `POST /api/library/resources` (فایل با multer) | `#/library` | `resources`, `resource_files` |
| UC-19 مشاهده منابع | `GET /api/library/resources` (فقط فعال) | `#/library` | `resources` |
| UC-20 جست‌وجوی منابع | `GET /api/library/resources?q=&category=` | `#/library` | `resources` |
| UC-21 دریافت فایل منبع | `GET /api/library/resources/:id/download` | `#/library` | `resources`, `resource_files` |
| UC-22 نظارت بر منابع | `GET /api/library/moderation` | `#/library` (مدیر) | `resources`, `moderation_history` |
| UC-23 حذف یا غیرفعال‌سازی منبع | `POST /api/library/resources/:id/approve\|reject\|deactivate\|reactivate` | `#/library` (مدیر) | `resources`, `moderation_history` |
| UC-24 مدیریت کاربران | `GET /api/admin/users` ، `PUT /api/admin/users/:id/status` | `#/admin` ← کاربران | `users` |
| UC-25 مدیریت دوره‌ها توسط مدیر | `GET /api/admin/courses` ، `PUT /api/admin/courses/:id/status` | `#/admin` ← دوره‌ها | `courses` |
| UC-26 مشاهده گزارش فعالیت‌ها | `GET /api/admin/logs?user=&type=&from=&to=` | `#/admin` ← گزارش فعالیت‌ها | `activity_logs` |
| آزمون — تعریف آزمون و سؤال | `POST /api/exams` | `#/course/:id` (استاد مالک) | `exams`, `exam_questions` |
| آزمون — فهرست آزمون‌های دوره | `GET /api/exams/course/:courseId` | `#/course/:id` ، `#/exams` | `exams`, `exam_attempts` |
| آزمون — شروع (بررسی عضویت، زمان، تلاش قبلی) | `POST /api/exams/:id/start` | `#/exam/:id` | `exam_attempts`, `course_memberships` |
| آزمون — ذخیره پاسخ | `POST /api/exams/:id/answer` | `#/exam/:id` | `exam_answers` |
| آزمون — تحویل (خودکار با پایان وقت) | `POST /api/exams/:id/submit` | `#/exam/:id` | `exam_attempts` |
| آزمون — مشاهده نتیجه | `GET /api/exams/:id/result` | `#/result/:id` | `exam_attempts`, `exam_answers` |
| آزمون — فهرست تلاش‌ها | `GET /api/exams/:id/attempts` | `#/grade/:id` (استاد) | `exam_attempts`, `exam_answers` |
| آزمون — تصحیح تشریحی و نمره نهایی | `POST /api/exams/attempts/:attemptId/grade` | `#/grade/:id` (استاد) | `exam_answers`, `exam_attempts` |
