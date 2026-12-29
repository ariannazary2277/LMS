# سامانه مدیریت آموزش و کتابخانه مجازی دانشگاهی

سامانه مدیریت آموزش و کتابخانه مجازی؛ بر اساس مستند مشخصات موارد کاربرد
(UC-01 تا UC-26)، دیاگرام کلاس، دیاگرام استقرار و دیاگرام توالی آزمون.
دانشجو و استاد ثبت‌نام می‌کنند و وارد می‌شوند؛ استاد دوره می‌سازد و مطلب
منتشر می‌کند؛ دانشجو درخواست عضویت می‌دهد و پس از تأیید استاد به مطالب
دوره دسترسی پیدا می‌کند؛ دانشجو و استاد منبع به کتابخانه مجازی ارسال
می‌کنند و مدیر منابع را بررسی و تأیید یا رد می‌کند؛ استاد آزمون تعریف
می‌کند، دانشجو در آزمون شرکت می‌کند و استاد سؤال‌های تشریحی را تصحیح
می‌کند؛ مدیر سامانه کاربران، دوره‌ها و گزارش فعالیت‌ها را مدیریت می‌کند.

## معماری (مطابق دیاگرام استقرار)

```
مرورگر کاربر --HTTPS--> Nginx --HTTP--> سرور برنامه (Linux / Node.js + Express)
                                        |-- احراز هویت و حساب کاربری
                                        |-- مدیریت دوره‌ها
                                        |-- کتابخانه مجازی
                                        |-- مدیریت سامانه و گزارش‌ها
                                        |-- آزمون
                                        |--SMTP/HTTPS--> سرویس ارسال ایمیل و پیامک
                                        |--TCP/IP--> PostgreSQL
                                        |--SFTP--> سرور ذخیره‌سازی فایل
```

- **فرانت‌اند** (`frontend/`): تک‌صفحه‌ای (SPA) با HTML/CSS/JavaScript خالص،
  راست‌به‌چپ، فونت وزیرمتن. مسیریابی با hash انجام می‌شود.
- **بک‌اند** (`backend/`): Node.js 20 + Express. لایه دسترسی به داده در
  `backend/src/dal.js` است و routeها هیچ SQL خامی ندارند.
- **پایگاه داده** (`database/`): PostgreSQL 16؛ طرح کامل در `schema.sql`
  و داده‌های نمایشی در `seed.sql`.
- **فایل‌ها**: با `multer` در پوشه `uploads/` ذخیره می‌شوند (در Docker یک
  volume)؛ دانلود فقط از مسیر API و با بررسی مجوز انجام می‌شود.
- **ایمیل/پیامک**: کد بازیابی رمز در `POST /api/auth/forgot` ساخته می‌شود.
  در محیط production باید از طریق SMTP/پیامک ارسال شود؛ فعلاً فقط در حالت
  نمایشی کد در پاسخ برگردانده می‌شود تا جریان قابل آزمایش باشد.

## نگاشت دیاگرام‌ها به کد

- **یوزکیس → مسیرها**: جدول کامل در `docs/USE_CASE_MAP.md`؛ مثلاً UC-01 ثبت‌نام
  به `POST /api/auth/register`، UC-11 درخواست عضویت به
  `POST /api/courses/:id/join` و UC-22 نظارت به `GET /api/library/moderation`.
- **دیاگرام کلاس → جدول‌ها**: `users` (با `student_number` و `teacher_code`)،
  `reset_codes`، `courses`، `course_memberships` (با قید «هر دانشجو برای هر
  دوره فقط یک درخواست فعال دارد»)، `course_materials` و `material_attachments`،
  `resources` و `resource_files` و `moderation_history`، `activity_logs`.
- **دیاگرام‌های توالی/فعالیت → جریان‌ها**: جزئیات در
  `docs/ARCHITECTURE.md`؛ از جمله جریان ورود، ارسال و نظارت منبع، عضویت در
  دوره و آزمون (شروع، ذخیره پاسخ، تحویل خودکار با پایان وقت، تصحیح تشریحی).

## اجرا با Docker (پیشنهادی)

```bash
cp .env.example .env
docker compose up --build
```

سپس مرورگر را باز کنید: http://localhost:3000

## اجرا بدون Docker

پیش‌نیاز: Node.js 20 و PostgreSQL 16.

```bash
# ۱) پایگاه داده
createdb lms
psql -d lms -f database/schema.sql
psql -d lms -f database/seed.sql

# ۲) بک‌اند و فرانت‌اند (فرانت‌اند را خود Express سرو می‌کند)
cp .env.example .env
cd backend
npm install
npm start
```

سپس http://localhost:3000 را باز کنید.

## حالت نمایشی (بدون پایگاه داده)

اگر `DATABASE_URL` در دسترس نباشد، سرور با یک هشدار وارد حالت نمایشی
می‌شود و داده‌ها را در حافظه نگه می‌دارد؛ همه جریان‌ها (ورود، دوره،
کتابخانه، آزمون، مدیریت) با همان داده‌های نمایشی کار می‌کنند. داده‌های
این حالت با ری‌استارت سرور از بین می‌روند. در صفحه اصلی یک بنر زرد این
موضوع را اعلام می‌کند.

## حساب‌های نمایشی

رمز همه حساب‌ها: **`123456`**

| نام کاربری | نقش | توضیح |
|---|---|---|
| `admin` | مدیر سامانه | مدیریت کاربران، دوره‌ها، نظارت منابع، گزارش‌ها |
| `ostad1` | استاد | مالک دوره‌های نمایشی؛ ایجاد دوره، مطلب و آزمون |
| `daneshjoo1` | دانشجو | عضو تأییدشده دوره «شبکه‌های کامپیوتری» |
| `daneshjoo2` | دانشجو | درخواست عضویتش در دوره شبکه در انتظار بررسی است |

هش‌های bcrypt در `database/seed.sql` واقعی‌اند و با رمز `123456` تولید
شده‌اند. **در محیط واقعی حتماً رمزها را عوض کنید و seed را با داده واقعی
جایگزین کنید.**

## ساختار پروژه

```
.
├── README.md
├── docker-compose.yml
├── .env.example
├── .gitignore
├── database/
│   ├── schema.sql        # طرح کامل PostgreSQL
│   └── seed.sql          # داده‌های نمایشی
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   ├── server.js         # نقطه ورود Express
│   └── src/
│       ├── db.js         # اتصال pg + فروشگاه حافظه‌ای (حالت نمایشی)
│       ├── dal.js        # لایه دسترسی به داده
│       ├── auth.js       # bcrypt ، JWT ، میان‌افزار نقش، ثبت گزارش
│       └── routes/
│           ├── auth.js    # UC-01 تا UC-05
│           ├── courses.js # UC-08 تا UC-17
│           ├── library.js # UC-18 تا UC-23
│           ├── exams.js   # ماژول آزمون (دیاگرام توالی آزمون)
│           └── admin.js   # UC-24 تا UC-26
├── frontend/
│   ├── index.html
│   ├── styles.css
│   └── app.js            # SPA با مسیریابی hash
├── docs/
│   ├── ARCHITECTURE.md
│   └── USE_CASE_MAP.md
└── uploads/              # فایل‌های ارسالی (در git نیست)
```

## نکات امنیتی

- رمز عبور **هرگز** به‌صورت متن آشکار ذخیره نمی‌شود؛ فقط هش bcrypt
  (`bcryptjs` با cost=10) در `users.password_hash` نگه داشته می‌شود.
- نشست‌ها با JWT امضاشده با `JWT_SECRET` صادر می‌شوند و ۲۴ ساعت اعتبار
  دارند؛ `JWT_SECRET` را در `.env` با یک مقدار تصادفی و بلند عوض کنید.
- بررسی نقش در **هر** مسیر انجام می‌شود (`authRequired` و
  `requireRole`)؛ علاوه بر آن مالکیت دوره و عضویت تأییدشده هم در هر
  عملیات حساس بررسی می‌شود (مثلاً فقط استاد مالک می‌تواند مطلب دوره‌اش
  را ویرایش کند و فقط اعضای تأییدشده مطالب را می‌بینند).
- کد بازیابی رمز ۶ رقمی، ۱۵ دقیقه اعتبار دارد و یک‌بارمصرف است.
- حجم و نوع فایل‌های ارسالی محدود است (پیش‌فرض ۲۰ مگابایت،
  `MAX_FILE_MB`).

## نکات و محدودیت‌ها

- UC-06/UC-07 (تأیید/رد ثبت‌نام توسط مدیر) فقط وقتی کاربرد دارند که
  سیاست تأیید مدیر فعال باشد؛ پیش‌فرض ثبت‌نام آزاد است. با
  `ADMIN_APPROVAL_REQUIRED=true` حساب‌های جدید غیرفعال می‌مانند تا مدیر
  آن‌ها را فعال کند (جزئیات در `docs/USE_CASE_MAP.md`).
- ماژول آزمون در UC-01 تا UC-26 نبود و از دیاگرام توالی آزمون اضافه
  شده است.
- در `docker-compose.yml` خود Express فایل‌های ایستا را هم سرو می‌کند؛
  در استقرار واقعی یک Nginx جلوی آن قرار می‌گیرد (مطابق دیاگرام استقرار).

## تیم پروژه

| عضو | نقش |
|-----|-----|
| آرین نظری | تحلیل و طراحی سیستم، تضمین کیفیت و یکپارچگی نرم‌افزار، طراحی پایگاه داده و نمودارهای UML، هماهنگی و بازبینی مستندات، مشارکت در فرانت‌اند |
| کوشا کاظمی | توسعه‌دهنده بک‌اند |
| سینا بتی | توسعه‌دهنده فرانت‌اند |

توجه: در نسخه اولیه README این ریپازیتوری، پشتهٔ برنامه Django/Python ذکر شده بود. نسخه اجرایی تحویل‌شده در این ریپازیتوری Node.js 20 + Express + PostgreSQL است؛ دیاگرام استقرار فقط «سرور برنامه روی Linux» را مشخص می‌کند و زبان برنامه را تعیین نکرده است.

---

## English summary

A university LMS (education management + virtual library) built from the
use-case specification (UC-01–UC-26), class diagram, deployment diagram
and exam sequence diagram. Stack: Node.js 20 + Express backend,
PostgreSQL 16, vanilla-JS RTL Persian SPA frontend. Features: auth with
bcrypt + JWT, courses with membership requests, course materials, virtual
library with admin moderation, exams (MCQ auto-grading + descriptive
grading by the professor, countdown timer with auto-submit), admin panel
(users, courses, activity logs). Run with `docker compose up --build` or
see "اجرا بدون Docker" above. Demo accounts (password `123456`):
`admin`, `ostad1`, `daneshjoo1`, `daneshjoo2`. If PostgreSQL is
unreachable the server falls back to an in-memory demo store.
