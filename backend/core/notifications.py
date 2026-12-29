"""Notification helper (COMPLEMENTARY feature, proposal 4.1).

``notify_users`` creates exams.Notification rows. Unread counts are
derived from those rows by the list endpoint, so no separate counter
is kept.

Production hook: in production a Celery/RQ worker would consume a queue
(e.g. a Redis list ``notifications:queue``) and deliver e-mail/push
notifications. No worker is part of this MVP.
"""
import logging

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
    return list(Notification.objects.bulk_create(notifications))
