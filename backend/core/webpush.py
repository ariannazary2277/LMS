"""Web Push delivery for EXAM events only (proposal 4.1, complementary).

``send_exam_push`` sends a system (OS/browser) notification to every
browser a user subscribed from. It is called only from the two exam
triggers in exams/views.py — a new exam being published and a grading
result. It is deliberately NOT called from ``notify_users``: membership,
course-material and all other events stay in-app only.

If the VAPID keys are not configured (see settings WEBPUSH_VAPID_*),
sending is a no-op: the in-app Notification rows are still created.
A failure for one user never breaks the request that triggered the
notification — every error is caught and logged, and a 404/410 response
(expired subscription) deletes that subscription row.
"""
import json
import logging

from django.conf import settings
from pywebpush import WebPushException, webpush

logger = logging.getLogger(__name__)


def vapid_configured():
    """True when both VAPID keys are set in the environment."""
    return bool(settings.WEBPUSH_VAPID_PUBLIC_KEY and settings.WEBPUSH_VAPID_PRIVATE_KEY)


def send_exam_push(users, title, message, link=""):
    """Send a Web Push notification to each user's subscribed browsers.

    Returns the number of pushes successfully sent.
    """
    if not vapid_configured():
        logger.info("Web Push not configured (WEBPUSH_VAPID_* missing); skipping push for %r", title)
        return 0

    from exams.models import PushSubscription

    payload = json.dumps(
        {"title": title, "body": message, "url": link or "/exams"}, ensure_ascii=False
    )
    sent = 0
    for user in users:
        for sub in PushSubscription.objects.filter(user=user):
            try:
                webpush(
                    subscription_info={
                        "endpoint": sub.endpoint,
                        "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                    },
                    data=payload,
                    vapid_private_key=settings.WEBPUSH_VAPID_PRIVATE_KEY,
                    vapid_claims={"sub": settings.WEBPUSH_VAPID_SUBJECT},
                )
                sent += 1
            except WebPushException as exc:
                status = getattr(getattr(exc, "response", None), "status_code", None)
                if status in (404, 410):
                    # Expired/unsubscribed endpoint — drop it quietly.
                    sub.delete()
                    logger.info("Removed expired push subscription for %s", user)
                else:
                    logger.warning("Web Push failed for %s: %s", user, exc)
            except Exception as exc:  # never break the triggering request
                logger.warning("Web Push failed for %s: %s", user, exc)
    return sent
