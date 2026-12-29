'use strict';
/**
 * routes/auth.js — احراز هویت و حساب کاربری (UC-01 تا UC-05).
 * ثبت‌نام پیش‌فرض آزاد است؛ UC-06/UC-07 فقط وقتی ADMIN_APPROVAL_REQUIRED=true
 * باشد معنا پیدا می‌کنند (حساب تا فعال‌سازی توسط مدیر غیرفعال می‌ماند).
 */
const express = require('express');
const crypto = require('crypto');
const dal = require('../dal');
const auth = require('../auth');

const router = express.Router();
const ADMIN_APPROVAL_REQUIRED = process.env.ADMIN_APPROVAL_REQUIRED === 'true';

function publicUser(user) {
  return dal.toPublic(user);
}

/* UC-01 — ثبت‌نام دانشجو یا استاد */
router.post('/register', async (req, res, next) => {
  try {
    const { username, password, full_name, email, role, student_number, teacher_code } = req.body || {};
    if (!username || !password || !full_name || !email) {
      return res.status(400).json({ error: 'نام کاربری، رمز عبور، نام کامل و ایمیل الزامی‌اند.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' });
    }
    if (role && !['student', 'professor'].includes(role)) {
      return res.status(400).json({ error: 'نقش فقط می‌تواند دانشجو یا استاد باشد.' });
    }
    if (await dal.findUserByUsername(username)) {
      return res.status(409).json({ error: 'این نام کاربری قبلاً ثبت شده است.' });
    }
    if (await dal.findUserByEmail(email)) {
      return res.status(409).json({ error: 'این ایمیل قبلاً ثبت شده است.' });
    }
    const user = await dal.createUser({
      username, password_hash: auth.hashPassword(password), full_name, email,
      role: role || 'student', student_number, teacher_code,
      status: ADMIN_APPROVAL_REQUIRED ? 'inactive' : 'active',
    });
    await auth.logActivity(user.id, 'register', `ثبت‌نام کاربر ${username} (${user.role})`);
    return res.status(201).json({
      user: publicUser(user),
      token: ADMIN_APPROVAL_REQUIRED ? null : auth.signToken(user),
      message: ADMIN_APPROVAL_REQUIRED
        ? 'ثبت‌نام انجام شد؛ حساب شما پس از تأیید مدیر فعال می‌شود.'
        : 'ثبت‌نام با موفقیت انجام شد.',
    });
  } catch (e) { return next(e); }
});

/* UC-02 — ورود */
router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ error: 'نام کاربری و رمز عبور را وارد کنید.' });
    }
    const user = await dal.findUserByUsername(username);
    if (!user || !auth.comparePassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ error: 'حساب کاربری شما غیرفعال است. با مدیر سامانه تماس بگیرید.' });
    }
    await auth.logActivity(user.id, 'login', `ورود کاربر ${username}`);
    return res.json({ user: publicUser(user), token: auth.signToken(user) });
  } catch (e) { return next(e); }
});

/* UC-03 — درخواست کد بازیابی رمز */
router.post('/forgot', async (req, res, next) => {
  try {
    const { username } = req.body || {};
    const user = username ? await dal.findUserByUsername(username) : null;
    // پیام عمومی و غیرافشاگرانه: وجود یا نبود حساب فاش نمی‌شود.
    if (!user) return res.json({ message: 'اگر حسابی با این نام کاربری وجود داشته باشد، کد بازیابی ارسال می‌شود.' });
    const code = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await dal.createResetCode(user.id, code, expiresAt);
    await auth.logActivity(user.id, 'password_reset_requested', 'درخواست بازیابی رمز عبور');
    // در محیط واقعی کد از طریق ایمیل/پیامک ارسال می‌شود (سرویس خارجی در دیاگرام استقرار).
    // فقط در حالت نمایشی/توسعه کد در پاسخ برگردانده می‌شود تا جریان قابل آزمایش باشد.
    const demo = process.env.NODE_ENV !== 'production';
    return res.json({
      message: demo
        ? 'کد بازیابی (فقط در حالت نمایشی نمایش داده می‌شود):'
        : 'کد بازیابی به روش تماس ثبت‌شده شما ارسال شد.',
      ...(demo ? { reset_code: code } : {}),
    });
  } catch (e) { return next(e); }
});

/* UC-03 — تعیین رمز جدید با کد */
router.post('/reset', async (req, res, next) => {
  try {
    const { username, code, new_password } = req.body || {};
    if (!username || !code || !new_password) {
      return res.status(400).json({ error: 'نام کاربری، کد و رمز جدید الزامی‌اند.' });
    }
    if (String(new_password).length < 6) {
      return res.status(400).json({ error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' });
    }
    const user = await dal.findUserByUsername(username);
    if (!user) return res.status(400).json({ error: 'کد نامعتبر یا منقضی شده است.' });
    const rc = await dal.findValidResetCode(user.id, String(code));
    if (!rc) return res.status(400).json({ error: 'کد نامعتبر یا منقضی شده است.' });
    await dal.setUserPassword(user.id, auth.hashPassword(new_password));
    await dal.markResetCodeUsed(rc.id);
    await auth.logActivity(user.id, 'password_reset', 'رمز عبور با موفقیت تغییر کرد');
    return res.json({ message: 'رمز عبور جدید ثبت شد. اکنون می‌توانید وارد شوید.' });
  } catch (e) { return next(e); }
});

/* UC-04/UC-05 — اطلاعات کاربر جاری */
router.get('/me', auth.authRequired, (req, res) => res.json({ user: req.user }));

/* UC-04 — ویرایش پروفایل */
router.put('/profile', auth.authRequired, async (req, res, next) => {
  try {
    const { full_name, email, student_number, teacher_code } = req.body || {};
    if (email) {
      const other = await dal.findUserByEmail(email);
      if (other && other.id !== req.user.id) {
        return res.status(409).json({ error: 'این ایمیل متعلق به کاربر دیگری است.' });
      }
    }
    const updated = await dal.updateUser(req.user.id, { full_name, email, student_number, teacher_code });
    await auth.logActivity(req.user.id, 'profile_updated', 'پروفایل به‌روز شد');
    return res.json({ user: publicUser(updated) });
  } catch (e) { return next(e); }
});

module.exports = router;
