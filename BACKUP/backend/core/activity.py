"""Helpers for recording activity-log entries (UC-26).

Logging must never break the request it records, so failures are
swallowed silently (best-effort).
"""


def log_activity(user, action, details=""):
    """Record one ActivityLog row. ``user`` may be None (anonymous)."""
    try:
        from .models import ActivityLog

        ActivityLog.objects.create(user=user, action=action, details=details)
    except Exception:
        pass
