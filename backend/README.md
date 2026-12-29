# LMS Backend — Django + Django REST Framework

University LMS backend (proposal sections 2, 3, 5, 6, 7, 8).
Roles: professor (استاد), student (دانشجو), guest student (دانشجوی مهمان —
access only to courses explicitly granted). No admin target-user role;
user/course/resource management is via Django's built-in admin.

Complementary features (proposal 4.1/4.2): notifications and the exam
time limit are included and marked as complementary in the code.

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

Courses: `GET/POST /api/courses/`, `GET/PUT/PATCH/DELETE /api/courses/{id}/`
(DELETE deactivates), `POST /api/courses/{id}/request-access/`,
`GET /api/courses/{id}/requests/`,
`POST /api/courses/{id}/requests/{req_id}/approve/` and `.../reject/`,
`POST /api/courses/{id}/grant/ {user_id}`,
`GET/POST /api/courses/{id}/materials/`,
`GET /api/courses/{id}/materials/{mid}/download/`.

Library: `GET /api/library/resources/?search=&category=&author=`,
`GET /api/library/resources/{id}/`, `GET /api/library/resources/{id}/download/`,
`POST /api/library/resources/` (professor, multipart with `file`).

Exams: `GET/POST /api/courses/{id}/exams/`, `GET /api/exams/{id}/`,
`POST /api/exams/{id}/start/`, `POST /api/exams/{id}/answer/`,
`POST /api/exams/{id}/submit/`, `GET /api/exams/{id}/result/`,
`GET /api/exams/{id}/attempts/`, `POST /api/exams/attempts/{aid}/grade/`.

Notifications (complementary): `GET /api/notifications/`,
`POST /api/notifications/{id}/read/`.

All list endpoints are paginated: `{count, next, previous, results}`.

## Tests

```bash
python manage.py test
```
