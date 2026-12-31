# پایگاه داده — جداول، فیلدها و ارتباط‌ها

> پایگاه داده: **PostgreSQL 16**. مدل‌ها در برنامه‌های Django `accounts`، `courses`،
> `library`، `exams` و `core` تعریف می‌شوند. قرارداد نام جدول: `app_model`
> (پیش‌فرض Django).

## ۱. نمودار ER (متن)

```
accounts.User 1───* courses.Course            (professor = استاد سازنده)
accounts.User 1───* courses.CourseMembership  (عضویت/درخواست دسترسی)
courses.Course 1───* courses.CourseMembership
courses.Course 1───* courses.CourseMaterial
courses.CourseMaterial 1───* courses.Attachment
accounts.User 1───* library.Resource          (professor = ثبت‌کننده منبع)
library.Resource 1───* library.ResourceFile
library.Resource 1───* library.ModerationHistory (سابقه نظارت مدیر)
accounts.User 1───* library.ModerationHistory (reviewed_by = مدیر بررسی‌کننده)
accounts.User 1───* core.ActivityLog           (گزارش فعالیت‌ها، UC-26)
courses.Course 1───* exams.Exam
exams.Exam 1───* exams.Question
accounts.User 1───* exams.ExamAttempt
exams.Exam 1───* exams.ExamAttempt
exams.ExamAttempt 1───* exams.Answer
exams.Question 1───* exams.Answer
accounts.User 1───* core.Notification
accounts.User 1───* accounts.ResetCode
```

## ۲. نمودار ER (Mermaid)

```mermaid
erDiagram
    User ||--o{ Course : creates
    User ||--o{ CourseMembership : has
    Course ||--o{ CourseMembership : has
    Course ||--o{ CourseMaterial : has
    CourseMaterial ||--o{ Attachment : has
    User ||--o{ Resource : submits
    Resource ||--o{ ResourceFile : has
    Resource ||--o{ ModerationHistory : reviewed
    User ||--o{ ModerationHistory : reviews
    User ||--o{ ActivityLog : logs
    Course ||--o{ Exam : has
    Exam ||--o{ Question : has
    User ||--o{ ExamAttempt : takes
    Exam ||--o{ ExamAttempt : has
    ExamAttempt ||--o{ Answer : has
    Question ||--o{ Answer : answers
    User ||--o{ Notification : receives
    User ||--o{ ResetCode : requests
```

## ۳. جداول

### ۳٫۱ `accounts.User` — کاربر

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK، عدد صحیح | شناسه |
| `username` | رشته، یکتا | نام کاربری (ورود) |
| `password` | رشته | هش رمز عبور Django (هرگز متن ساده) |
| `full_name` | رشته | نام کامل |
| `email` | رشته | ایمیل |
| `role` | رشته | `professor` (استاد) / `student` (دانشجو) / `guest` (دانشجوی مهمان) / `admin` (مدیر سامانه) |
| `approval_status` | رشته | `pending` / `approved` / `rejected` — وضعیت تأیید ثبت‌نام (UC-06/UC-07؛ فقط با سیاست تأیید مدیر) |
| `student_number` | رشته، nullable | شماره دانشجویی |
| `teacher_code` | رشته، nullable | کد استادی |
| `is_active` | بولین | فعال بودن حساب |
| `created_at` / `updated_at` | زمان | زمان ایجاد/به‌روزرسانی |

### ۳٫۲ `accounts.ResetCode` — کد بازیابی رمز عبور

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `user` | FK → `accounts.User` | کاربر درخواست‌کننده |
| `code` | رشته | کد بازیابی (در محیط دمو در پاسخ API با `demo_code` برگردانده می‌شود) |
| `created_at` | زمان | زمان صدور |
| `expires_at` | زمان | انقضای کد |
| `used` | بولین | مصرف‌شده یا نه |

### ۳٫۳ `courses.Course` — کورس

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `title` | رشته | عنوان کورس |
| `description` | متن | توضیحات |
| `professor` | FK → `accounts.User` | استاد سازنده کورس |
| `created_at` / `updated_at` | زمان | زمان ایجاد/به‌روزرسانی |

### ۳٫۴ `courses.CourseMembership` — عضویت و درخواست دسترسی

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `course` | FK → `courses.Course` | کورس |
| `user` | FK → `accounts.User` | کاربر |
| `status` | رشته | `pending` (در انتظار) / `approved` (تاییدشده) / `rejected` (ردشده) |
| `created_at` / `updated_at` | زمان | زمان درخواست/تغییر وضعیت |

یکتایی `(course, user)` برقرار است. دانشجوی مهمان فقط به کورس‌هایی دسترسی دارد
که عضویت `approved` برای او ثبت شده باشد (از طریق تایید درخواست یا `grant` مستقیم).

### ۳٫۵ `courses.CourseMaterial` — محتوای آموزشی کورس

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `course` | FK → `courses.Course` | کورس |
| `title` | رشته | عنوان محتوا |
| `text` | متن، nullable | متن آموزشی (بدون فایل هم ممکن است) |
| `status` | رشته | `draft` (پیش‌نویس) / `published` (منتشرشده) |
| `created_at` / `updated_at` | زمان | زمان ایجاد/به‌روزرسانی |

### ۳٫۶ `courses.Attachment` — فایل ضمیمه محتوا

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `material` | FK → `courses.CourseMaterial` | محتوای مربوط |
| `file` | فایل | فایل بارگذاری‌شده (نوع و حجم در بک‌اند بررسی می‌شود) |
| `uploaded_at` | زمان | زمان بارگذاری |

### ۳٫۷ `library.Resource` — منبع کتابخانه مجازی

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `title` | رشته | عنوان منبع |
| `author` | رشته | نویسنده |
| `category` | رشته | دسته‌بندی |
| `description` | متن | توضیحات |
| `professor` | FK → `accounts.User` | استادی که منبع را ثبت کرده است |
| `status` | رشته | `pending` (در انتظار بررسی) / `approved` (تأییدشده) / `rejected` (ردشده) — وضعیت نظارت مدیر (UC-22) |
| `is_active` | بولین | فعال بودن منبع (غیرفعال‌سازی مدیر، UC-23) |
| `created_at` | زمان | زمان ثبت |

> ثبت منبع توسط استاد، دانشجو و دانشجوی مهمان انجام می‌شود (مدیر بارگذاری
> نمی‌کند). منبع استاد با `status=approved` بلافاصله منتشر می‌شود؛ منبع
> دانشجو/مهمان با `status=pending` ذخیره می‌شود و پس از تأیید مدیر
> (`POST /api/library/resources/{id}/approve/`) در فهرست عمومی دیده می‌شود؛
> رد یا غیرفعال‌سازی آن در `library.ModerationHistory` ثبت می‌شود.

### ۳٫۸ `library.ResourceFile` — فایل منبع کتابخانه

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `resource` | FK → `library.Resource` | منبع مربوط |
| `file` | فایل | فایل منبع |
| `uploaded_at` | زمان | زمان بارگذاری |


### ۳٫۹ `library.ModerationHistory` — سابقه نظارت بر منابع (UC-22/UC-23)

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `resource` | FK → `library.Resource` | منبع مربوط |
| `reviewed_by` | FK → `accounts.User` | مدیر بررسی‌کننده |
| `action` | رشته | `approve` / `reject` / `deactivate` / `reactivate` |
| `reason` | متن | دلیل اقدام (اختیاری) |
| `created_at` | زمان | زمان بررسی |

### ۳٫۱۰ `core.ActivityLog` — گزارش فعالیت‌ها (UC-26)

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `user` | FK → `accounts.User` (nullable) | کاربر انجام‌دهنده رویداد |
| `action` | رشته | نوع رویداد، مثلاً `login`، `register`، `admin_user_set_active`، `moderation_approve` |
| `details` | متن | جزئیات رویداد |
| `created_at` | زمان | زمان وقوع |

### ۳٫۱۱ `exams.Exam` — آزمون

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `course` | FK → `courses.Course` | کورس مربوط |
| `title` | رشته | عنوان آزمون |
| `description` | متن | توضیحات |
| `time_limit_minutes` | عدد صحیح، nullable | محدودیت زمانی به دقیقه — **قابلیت تکمیلی** |
| `available_from` | زمان، nullable | آغاز بازه شرکت در آزمون (خالی یعنی بدون محدودیت) |
| `available_to` | زمان، nullable | پایان بازه شرکت در آزمون (خالی یعنی بدون محدودیت) |
| `show_result` | بولین | نمایش نتیجه به دانشجو |
| `is_published` | بولین | منتشرشده یا نه |
| `created_by` | FK → `accounts.User` | استاد سازنده |
| `created_at` | زمان | زمان ایجاد |

### ۳٫۱۲ `exams.Question` — پرسش آزمون

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `exam` | FK → `exams.Exam` | آزمون مربوط |
| `text` | متن | متن پرسش |
| `qtype` | رشته | `mcq` (چهارگزینه‌ای) / `descriptive` (تشریحی) |
| `options` | JSON، nullable | گزینه‌های پرسش چندگزینه‌ای |
| `correct_option` | عدد صحیح، nullable | شماره گزینه صحیح (از صفر) برای پرسش چندگزینه‌ای |
| `points` | عدد صحیح | نمره پرسش |

### ۳٫۱۳ `exams.ExamAttempt` — تلاش دانشجو در آزمون

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `exam` | FK → `exams.Exam` | آزمون |
| `student` | FK → `accounts.User` | دانشجو |
| `status` | رشته | `in_progress` / `waiting_grading` / `graded` |
| `started_at` | زمان | زمان شروع |
| `submitted_at` | زمان، nullable | زمان ثبت نهایی |
| `total_score` | عدد اعشاری، nullable | نمره نهایی (پس از تصحیح) |

### ۳٫۱۴ `exams.Answer` — پاسخ دانشجو به یک پرسش

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `attempt` | FK → `exams.ExamAttempt` | تلاش مربوط |
| `question` | FK → `exams.Question` | پرسش |
| `selected_option` | عدد صحیح، nullable | شماره گزینه انتخاب‌شده (پرسش چندگزینه‌ای) |
| `text` | متن | پاسخ تشریحی دانشجو |
| `score` | عدد اعشاری، nullable | نمره این پاسخ (پرسش تشریحی توسط استاد نمره‌دهی می‌شود) |
| `is_graded` | بولین | تصحیح شده یا نه |

### ۳٫۱۵ `core.Notification` — اعلان (قابلیت تکمیلی)

| فیلد | نوع | توضیح |
|---|---|---|
| `id` | PK | شناسه |
| `user` | FK → `accounts.User` | گیرنده اعلان |
| `title` | رشته | عنوان اعلان |
| `message` | متن | متن اعلان |
| `is_read` | بولین | خوانده‌شده یا نه |
| `created_at` | زمان | زمان ایجاد |

اعلان هنگام انتشار محتوای جدید، ایجاد آزمون یا تغییر وضعیت کورس برای کاربران
مجاز ایجاد می‌شود (صف Redis).

## ۴. نکات

- همه فهرست‌ها در API صفحه‌بندی می‌شوند (`{count, next, previous, results}`).
- حذف کورس، عضویت‌ها، محتواها، آزمون‌ها و پرسش‌های آن را نیز حذف می‌کند
  (CASCADE در سطح مدل).
- فایل‌ها در پایگاه داده ذخیره نمی‌شوند؛ فقط مسیر فایل در `MEDIA_ROOT` نگهداری
  می‌شود و دانلود پس از بررسی مجوز انجام می‌شود.
