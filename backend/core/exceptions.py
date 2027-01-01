"""Translate framework default error messages to formal Persian.

Custom ``detail`` strings in our views and serializers are already
Persian; this handler only covers the generic messages Django REST
Framework, SimpleJWT and Django's password validators produce, which
the frontend shows verbatim through ``extractError``.

Django's own ``fa`` translations already Persian-ize most of these,
but a few are awkward or missing entirely, so both the English
original and Django's rendering are mapped to clean formal Persian.
"""
from rest_framework.views import exception_handler


PERSIAN_MESSAGES = {
    # Not authenticated (DRF default, and Django's fa rendering of it).
    "Authentication credentials were not provided.": "برای دسترسی باید وارد شوید.",
    "اطلاعات برای اعتبارسنجی ارسال نشده است.": "برای دسترسی باید وارد شوید.",
    # Login failure (SimpleJWT default, and Django's fa rendering of it).
    "No active account found with the given credentials": "نام کاربری یا رمز عبور نامعتبر است.",
    "هیچ اکانت فعالی برای اطلاعات داده شده یافت نشد": "نام کاربری یا رمز عبور نامعتبر است.",
    # Required / blank fields.
    "This field is required.": "این فیلد الزامی است.",
    "این مقدار لازم است.": "این فیلد الزامی است.",
    "This field may not be blank.": "این فیلد نباید خالی باشد.",
    "این مقدار نباید خالی باشد.": "این فیلد نباید خالی باشد.",
    "This field may not be null.": "این فیلد نباید خالی باشد.",
    # Unique username (Django's fa rendering is already fine; kept as-is).
    "A user with that username already exists.": "کاربری با آن نام کاربری وجود دارد.",
    # Invalid e-mail (Django's fa rendering has a typo: «صحبح»).
    "Enter a valid email address.": "ایمیل معتبر وارد کنید.",
    "پست الکترونیکی صحبح وارد کنید.": "ایمیل معتبر وارد کنید.",
    # Password validators (the short/too-similar ones have no fa translation).
    "This password is too short. It must contain at least 8 characters.": "رمز عبور کوتاه است؛ دست‌کم ۸ نویسه لازم است.",
    "This password is too common.": "رمز عبور بیش از حد رایج است.",
    "این رمز عبور بسیار رایج است.": "رمز عبور بیش از حد رایج است.",
    "This password is entirely numeric.": "رمز عبور نباید فقط عدد باشد.",
    "رمز شما کلا عدد است": "رمز عبور نباید فقط عدد باشد.",
    "The password is too similar to the username.": "رمز عبور بیش از حد شبیه نام کاربری است.",
    "This password is too similar to the username.": "رمز عبور بیش از حد شبیه نام کاربری است.",
    # Generic permission / not-found (Django's fa rendering is already fine).
    "You do not have permission to perform this action.": "شما اجازه انجام این کار را ندارید.",
    "Not found.": "یافت نشد.",
    # Token errors.
    "Invalid token.": "توکن نامعتبر است.",
    "توکن هدر نامعتبر است.": "توکن نامعتبر است.",
    "Token is invalid or expired": "توکن نامعتبر است یا منقضی شده است.",
}


def _translate(value):
    if isinstance(value, str):
        mapped = PERSIAN_MESSAGES.get(value) or PERSIAN_MESSAGES.get(value.strip())
        if mapped:
            return mapped
        if value.startswith("Request was throttled."):
            return "درخواست‌ها بیش از حد مجاز است؛ لطفاً کمی بعد دوباره تلاش کنید."
        return value
    if isinstance(value, list):
        return [_translate(v) for v in value]
    if isinstance(value, dict):
        return {k: _translate(v) for k, v in value.items()}
    return value


def persian_exception_handler(exc, context):
    """DRF exception handler that Persian-izes framework defaults."""
    response = exception_handler(exc, context)
    if response is not None:
        response.data = _translate(response.data)
    return response
