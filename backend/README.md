# LMS Backend — Django + Django REST Framework

University LMS backend: Python 3.12, Django 4.2 LTS, Django REST
Framework, PostgreSQL 16, Redis (cache + notification queue).

Roles: professor (استاد), student (دانشجو), guest student (دانشجوی مهمان —
access only to courses explicitly granted), and system admin (مدیر سامانه).
The admin manages users, courses, library moderation and activity logs
through the `/api/admin/` endpoints and the admin panel in the frontend;
Django's built-in admin site is also available. Self-registration as
admin is not allowed.

Complementary features: notifications and the exam time limit are
included and marked as complementary in the code.

## Setup

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # edit SECRET_KEY etc.
python manage.py migrate
python manage.py seed_demo   # admin / ostad1 / daneshjoo1 / mehman1, password 123456
python manage.py runserver
```

Production: set `DATABASE_URL` (postgres://) and `REDIS_URL`; otherwise
SQLite (`db.sqlite3`) and a local-memory cache are used as graceful
fallbacks. Serve with gunicorn: `gunicorn lms_project.wsgi`.

## API

Base: `/api/` — JWT auth (`Authorization: Bearer <access>`).
Auth: `POST /api/auth/register/`, `POST /api/auth/login/` (returns
`{access, refresh, user}`), `POST /api/auth/token/refresh/`,
`GET /api/auth/me/`, `PUT /api/auth/profile/`,
`POST /api/auth/password-reset/request/` (returns `demo_code` only when
email is not configured), `POST /api/auth/password-reset/confirm/`,
`POST /api/auth/logout/`.

Courses: `GET/POST /api/courses/`, `GET /api/courses/discoverable/`
(courses the user has no approved membership in, so access can be
requested), `GET/PUT/PATCH/DELETE /api/courses/{id}/`
(DELETE deactivates), `POST /api/courses/{id}/request-access/`,
`GET /api/courses/{id}/requests/`,
`POST /api/courses/{id}/requests/{req_id}/approve/` and `.../reject/`,
`POST /api/courses/{id}/grant/ {user_id}`,
`GET/POST /api/courses/{id}/materials/`,
`GET /api/courses/{id}/materials/{mid}/download/`.

Library: `GET /api/library/resources/?search=&category=&author=`,
`GET /api/library/resources/{id}/`, `GET /api/library/resources/{id}/download/`,
`POST /api/library/resources/` (professor, multipart with `file`).

Exams: `GET/POST /api/courses/{id}/exams/`, `GET /api/exams/{id}/`
(`correct_option` is only returned to the course professor),
`POST /api/exams/{id}/start/` (enforces the availability window
`available_from`/`available_to` and one attempt per student),
`POST /api/exams/{id}/answer/`, `POST /api/exams/{id}/submit/`
(auto-submits a timed-out attempt), `GET /api/exams/{id}/result/`,
`GET /api/exams/{id}/attempts/`, `POST /api/exams/attempts/{aid}/grade/`.

Admin panel (`/api/admin/`, admin role only): `GET /api/admin/users/`,
`POST /api/admin/users/{id}/set-active/`, `GET /api/admin/registrations/`,
`POST /api/admin/registrations/{id}/approve|reject/`,
`GET /api/admin/courses/`, `POST /api/admin/courses/{id}/set-active/`,
`GET /api/admin/logs/`, plus library moderation
`GET /api/library/resources/moderation/` and
`POST /api/library/resources/{id}/approve|reject|deactivate|reactivate/`.

Notifications (complementary): `GET /api/notifications/`,
`POST /api/notifications/{id}/read/`.

All list endpoints are paginated: `{count, next, previous, results}`.

## Tests

```bash
python manage.py test
```
