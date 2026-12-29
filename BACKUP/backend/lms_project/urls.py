"""Root URL configuration for the LMS project."""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/admin/", include("accounts.admin_urls")),
    path("api/courses/", include("courses.urls")),
    path("api/library/", include("library.urls")),
    # exams.urls provides /api/exams/..., /api/courses/{id}/exams/ and
    # /api/notifications/... (notifications live in the exams app).
    path("api/", include("exams.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
