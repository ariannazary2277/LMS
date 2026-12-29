"""Notification helper (COMPLEMENTARY feature, proposal 4.1).

``notify_users`` creates exams.Notification rows and, best-effort,
increments a per-user unread counter in Redis. Redis failure must never
break the request, so all cache work is wrapped in try/except.

Production hook: in production a Celery/RQ worker would consume a queue
(e.g. a Redis list ``notifications:queue``) and deliver e-mail/push
notifications. No worker is part of this MVP.
"""
import logging

from django.core.cache import cache

logger = logging.getLogger(__name__)


def notify_users(users, title, message, link=""):
    """Create a Notification row for each user in ``users``.

    Returns the list of created Notification objects.
    """
    from exams.models import Notification

    notifications = [
        Notification(user=user, title=title, message=message, link=link or "")
        for user in users
    ]
    created = Notification.objects.bulk_create(notifications)
    # Best-effort Redis unread-counter increment; never break the request.
    try:
        for user in users:
            cache.incr(f"notifications:unread:{user.id}", 1)
    except Exception:  # noqa: BLE001 - cache backend may be down
        logger.warning("Redis notification counter increment failed", exc_info=True)
    return list(created)
