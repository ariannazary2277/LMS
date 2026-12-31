# نگاشت موارد کاربرد به API، صفحه و جدول

> مرجع: پیشنهاد پروژه، بخش ۵ (موارد کاربرد ۵٫۱ تا ۵٫۳) و مشخصات موارد کاربرد
> UC-01 تا UC-26.

## نکات مهم درباره محدوده

- **UC-06 / UC-07 (تایید/رد ثبت‌نام توسط مدیر) فقط وقتی اعمال می‌شوند که سیاست
  تأیید مدیر فعال باشد** (`ADMIN_APPROVAL_REQUIRED=true`)؛ در این حالت ثبت‌نام
  جدید با وضعیت «در انتظار بررسی» و حساب غیرفعال ثبت می‌شود تا مدیر آن را
  تأیید یا رد کند (`GET /api/admin/registrations/`، `POST
  /api/admin/registrations/{id}/approve|reject/`، صفحه `AdminPanel.jsx`).
  پیش‌فرض: **ثبت‌نام آزاد** است و این دو مورد کاربرد فعال نیستند.
- **نقش «مدیر سامانه» (admin) به‌عنوان نقش چهارم وجود دارد** (علاوه بر استاد،
  دانشجو و دانشجوی مهمان): مدیریت کاربران (`/api/admin/users/`)، مدیریت
  دوره‌ها (`/api/admin/courses/`)، نظارت بر منابع کتابخانه
  (`/api/library/resources/moderation/` و تأیید/رد/غیرفعال‌سازی با ثبت سابقه
  نظارت) و مشاهده گزارش فعالیت‌ها (`/api/admin/logs/`)، همه از طریق پنل مدیر
  در فرانت‌اند (`AdminPanel.jsx`) و API. مدیریت از طریق **Django admin** نیز
  همچنان در دسترس است.
- **اعلان‌ها و محدودیت زمانی آزمون قابلیت‌های تکمیلی** هستند (پیشنهاد، بخش ۴)؛
  در جدول با علامت «(تکمیلی)» مشخص شده‌اند.

## ۱. موارد کاربرد اصلی پیشنهاد (بخش ۵)

| مورد کاربرد | API | صفحه فرانت‌اند | جدول‌ها |
|---|---|---|---|
| ۵٫۱ ورود به سامانه | `POST /api/auth/login/`، `GET /api/auth/me/`، `POST /api/auth/logout/`، `POST /api/auth/token/refresh/` | `Login.jsx`، `Dashboard.jsx` | `accounts.User` |
| ۵٫۲ ایجاد کورس و بارگذاری محتوای آموزشی | `POST /api/courses/`، `GET /api/courses/`، `POST /api/courses/{id}/materials/`، `GET /api/courses/{id}/materials/`، `GET /api/courses/{id}/materials/{mid}/download/` | `Courses.jsx`، `CourseDetail.jsx` | `courses.Course`، `courses.CourseMaterial`، `courses.Attachment` |
| ۵٫۳ دسترسی به کورس و شرکت در آزمون | `GET /api/courses/`، `POST /api/courses/{id}/request-access/`، `POST /api/courses/{id}/requests/{req_id}/approve\|reject/`، `POST /api/courses/{id}/grant/`، `GET /api/courses/{id}/exams/`، `POST /api/exams/{id}/start/`، `POST /api/exams/{id}/answer/`، `POST /api/exams/{id}/submit/`، `GET /api/exams/{id}/result/`، `POST /api/exams/attempts/{aid}/grade/` | `Courses.jsx`، `CourseDetail.jsx`، `TakeExam.jsx`، `GradeExam.jsx` | `courses.CourseMembership`، `exams.Exam`، `exams.Question`، `exams.ExamAttempt`، `exams.Answer` |

## ۲. موارد کاربرد UC-01 تا UC-26

| کد | مورد کاربرد | API | صفحه فرانت‌اند | جدول‌ها |
|---|---|---|---|---|
| UC-01 | ثبت‌نام کاربر | `POST /api/auth/register/` | `Register.jsx` | `accounts.User` |
| UC-02 | ورود به سامانه | `POST /api/auth/login/` | `Login.jsx` | `accounts.User` |
| UC-03 | بازیابی رمز عبور | `POST /api/auth/password-reset/request/`، `POST /api/auth/password-reset/confirm/` | `ForgotPassword.jsx` | `accounts.ResetCode`، `accounts.User` |
| UC-04 | مشاهده/ویرایش پروفایل | `GET /api/auth/me/`، `PUT /api/auth/profile/` | `Profile.jsx` | `accounts.User` |
| UC-05 | خروج از سامانه | `POST /api/auth/logout/` | `Layout.jsx` (دکمه خروج) | — (باطل‌شدن توکن تازه‌سازی) |
| UC-06 | تایید ثبت‌نام توسط مدیر | فقط با سیاست تأیید مدیر — به بخش ۳ مراجعه شود | `AdminPanel.jsx` | `accounts.User` |
| UC-07 | رد ثبت‌نام توسط مدیر | فقط با سیاست تأیید مدیر — به بخش ۳ مراجعه شود | `AdminPanel.jsx` | `accounts.User` |
| UC-08 | داشبورد نقش‌محور | `GET /api/courses/`، `GET /api/notifications/` | `Dashboard.jsx` | `courses.Course`، `core.Notification` |
| UC-09 | ایجاد کورس | `POST /api/courses/` | `Courses.jsx` | `courses.Course` |
| UC-10 | مشاهده فهرست کورس‌ها | `GET /api/courses/`، `GET /api/courses/discoverable/` (کورس‌هایی که هنوز عضو آن‌ها نیست — تا بتوان درخواست عضویت داد) | `Courses.jsx`، `Dashboard.jsx` | `courses.Course` |
| UC-11 | مشاهده جزئیات کورس | `GET /api/courses/{id}/` | `CourseDetail.jsx` | `courses.Course` |
| UC-12 | ویرایش کورس | `PUT/PATCH /api/courses/{id}/` | `CourseDetail.jsx` (از طریق `updateCourse` در `api.js`) | `courses.Course` |
| UC-13 | حذف کورس | `DELETE /api/courses/{id}/` | `CourseDetail.jsx` (از طریق `deleteCourse` در `api.js`) | `courses.Course` |
| UC-14 | درخواست عضویت در کورس | `POST /api/courses/{id}/request-access/` | `Courses.jsx` | `courses.CourseMembership` |
| UC-15 | تایید درخواست عضویت | `POST /api/courses/{id}/requests/{req_id}/approve/` | `CourseDetail.jsx` | `courses.CourseMembership` |
| UC-16 | رد درخواست عضویت | `POST /api/courses/{id}/requests/{req_id}/reject/` | `CourseDetail.jsx` | `courses.CourseMembership` |
| UC-17 | اعطای مستقیم دسترسی (دانشجوی مهمان) | `POST /api/courses/{id}/grant/` | `CourseDetail.jsx` | `courses.CourseMembership` |
| UC-18 | بارگذاری محتوای کورس | `POST /api/courses/{id}/materials/` | `CourseDetail.jsx` | `courses.CourseMaterial`، `courses.Attachment` |
| UC-19 | مشاهده/دانلود محتوای کورس | `GET /api/courses/{id}/materials/`، `GET /api/courses/{id}/materials/{mid}/download/` | `CourseDetail.jsx` | `courses.CourseMaterial`، `courses.Attachment` |
| UC-20 | ثبت منبع در کتابخانه (استاد، دانشجو یا دانشجوی مهمان؛ منبع استاد بلافاصله منتشر می‌شود، منبع دانشجو/مهمان در انتظار تایید مدیر است) | `POST /api/library/resources/` | `Library.jsx` | `library.Resource`، `library.ResourceFile` |
| UC-21 | جست‌وجوی منابع کتابخانه | `GET /api/library/resources/?search=&category=&author=` | `Library.jsx` | `library.Resource` |
| UC-22 | مشاهده جزئیات و دانلود منبع | `GET /api/library/resources/{id}/`، `GET /api/library/resources/{id}/download/` | `Library.jsx` | `library.Resource`، `library.ResourceFile` |
| UC-23 | ایجاد آزمون در کورس | `POST /api/courses/{id}/exams/`، `GET /api/courses/{id}/exams/` | `CourseDetail.jsx` | `exams.Exam`، `exams.Question` |
| UC-24 | شرکت در آزمون و ثبت پاسخ | `POST /api/exams/{id}/start/`، `POST /api/exams/{id}/answer/`، `POST /api/exams/{id}/submit/`، `GET /api/exams/{id}/result/` | `TakeExam.jsx` | `exams.ExamAttempt`، `exams.Answer` |
| UC-25 | تصحیح آزمون و ثبت نمره | `GET /api/exams/{id}/attempts/`، `POST /api/exams/attempts/{aid}/grade/` | `GradeExam.jsx` | `exams.ExamAttempt`، `exams.Answer` |
| UC-26 | اعلان‌ها (تکمیلی) | `GET /api/notifications/`، `POST /api/notifications/{id}/read/` | `NotificationBell.jsx`، `Dashboard.jsx` | `core.Notification` |

## ۳. مدیریت سامانه — نقش مدیر سامانه (بر اساس شماره‌گذاری UC در مشخصات موارد کاربرد)

| کد (مشخصات) | مورد کاربرد | API | صفحه فرانت‌اند | جدول‌ها |
|---|---|---|---|---|
| UC-06 | تایید درخواست ثبت‌نام (فقط با سیاست تأیید مدیر) | `GET /api/admin/registrations/`، `POST /api/admin/registrations/{id}/approve/` | `AdminPanel.jsx` (زبانه تأیید ثبت‌نام) | `accounts.User` (`approval_status`) |
| UC-07 | رد درخواست ثبت‌نام (فقط با سیاست تأیید مدیر) | `POST /api/admin/registrations/{id}/reject/` | `AdminPanel.jsx` | `accounts.User` (`approval_status`) |
| UC-22 | نظارت بر منابع کتابخانه | `GET /api/library/resources/moderation/?status=` | `AdminPanel.jsx` (زبانه نظارت بر منابع) | `library.Resource`، `library.ModerationHistory` |
| UC-23 | حذف یا غیرفعال‌سازی منبع | `DELETE /api/library/resources/{id}/` (آپلودکننده یا مدیر)، `POST /api/library/resources/{id}/reject/`، `POST /api/library/resources/{id}/deactivate/`، `POST /api/library/resources/{id}/reactivate/`، `POST /api/library/resources/{id}/approve/` | `AdminPanel.jsx`، `Library.jsx` | `library.Resource`، `library.ModerationHistory` |
| UC-24 | مدیریت کاربران | `GET /api/admin/users/`، `POST /api/admin/users/{id}/set-active/` | `AdminPanel.jsx` (زبانه کاربران) | `accounts.User` |
| UC-25 | مدیریت دوره‌ها توسط مدیر | `GET /api/admin/courses/`، `POST /api/admin/courses/{id}/set-active/` | `AdminPanel.jsx` (زبانه دوره‌ها) | `courses.Course` |
| UC-26 | مشاهده گزارش فعالیت‌ها | `GET /api/admin/logs/?user=&action=&from=&to=` | `AdminPanel.jsx` (زبانه گزارش فعالیت‌ها) | `core.ActivityLog` |

> همه این موارد علاوه بر API و پنل مدیر، در **Django admin** نیز قابل انجام‌اند.
> ثبت‌نام به‌عنوان مدیر از طریق فرم ثبت‌نام ممکن نیست؛ حساب مدیر فقط با
> `python manage.py seed_demo` (کاربر `admin`) یا از طریق Django admin ساخته می‌شود.

## ۴. قابلیت‌های تکمیلی

| قابلیت | API | صفحه |
|---|---|---|
| محدودیت زمانی آزمون (تکمیلی) | فیلد `time_limit_minutes` در `Exam`؛ شمارش معکوس و ثبت خودکار در `TakeExam.jsx` | `TakeExam.jsx`، `CourseDetail.jsx` (فرم ایجاد آزمون) |
| بازه شرکت در آزمون | فیلدهای `available_from` و `available_to` در `Exam`؛ دانشجو فقط در این بازه می‌تواند آزمون را شروع کند و پس از پایان مهلت زمانی، تلاش به‌صورت خودکار ثبت می‌شود | `TakeExam.jsx`، `CourseDetail.jsx` (فرم ایجاد آزمون) |
| اعلان‌ها (تکمیلی) | `GET /api/notifications/`، `POST /api/notifications/{id}/read/` | `NotificationBell.jsx` |
