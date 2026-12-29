'use strict';
/**
 * routes/admin.js — مدیریت سامانه (UC-24 تا UC-26).
 * همه مسیرها فقط برای مدیر سامانه (admin) هستند.
 * UC-06/UC-07 (تأیید/رد ثبت‌نام) وقتی ADMIN_APPROVAL_REQUIRED=true باشد،
 * از همین‌جا انجام می‌شود: فعال‌سازی حساب = تأیید، غیرفعال‌سازی = رد.
 */
const express = require('express');
const dal = require('../dal');
const auth = require('../auth');

const router = express.Router();

router.use(auth.authRequired, auth.requireRole('admin'));

/* UC-24 — فهرست کاربران (فیلتر بر اساس نقش، وضعیت، جست‌وجو) */
router.get('/users', async (req, res, next) => {
  try {
    const users = await dal.listUsers({ role: req.query.role, status: req.query.status, q: req.query.q });
    return res.json({ users: users.map((u) => dal.toPublic(u)) });
  } catch (e) { return next(e); }
});

/* UC-24 — فعال/غیرفعال کردن حساب کاربر (تأیید یا رد ثبت‌نام هم از همین‌جاست) */
router.put('/users/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body || {};
    if (!['active', 'inactive'].includes(status)) {
      return res.status(400).json({ error: 'وضعیت باید active یا inactive باشد.' });
    }
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ error: 'مدیر نمی‌تواند حساب خودش را غیرفعال کند.' });
    }
    const user = await dal.setUserStatus(req.params.id, status);
    if (!user) return res.status(404).json({ error: 'کاربر یافت نشد.' });
    await auth.logActivity(req.user.id, 'user_status_changed', `وضعیت کاربر ${user.username} به ${status} تغییر کرد`);
    return res.json({ user: dal.toPublic(user) });
  } catch (e) { return next(e); }
});

/* UC-25 — فهرست همه دوره‌ها + فعال/غیرفعال کردن دوره */
router.get('/courses', async (req, res, next) => {
  try {
    const courses = await dal.listCourses({ q: req.query.q, status: req.query.status });
    const enriched = [];
    for (const c of courses) {
      const owner = await dal.findUserById(c.owner_id);
      enriched.push({ ...c, owner_name: owner ? owner.full_name : null, member_count: await dal.countApprovedMembers(c.id) });
    }
    return res.json({ courses: enriched });
  } catch (e) { return next(e); }
});

router.put('/courses/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body || {};
    if (!['active', 'inactive'].includes(status)) {
      return res.status(400).json({ error: 'وضعیت باید active یا inactive باشد.' });
    }
    const course = await dal.setCourseStatus(req.params.id, status);
    if (!course) return res.status(404).json({ error: 'دوره یافت نشد.' });
    await auth.logActivity(req.user.id, 'course_status_changed', `وضعیت دوره «${course.title}» به ${status} تغییر کرد`);
    return res.json({ course });
  } catch (e) { return next(e); }
});

/* UC-26 — گزارش فعالیت‌ها (فیلتر: کاربر، نوع، بازه زمانی) */
router.get('/logs', async (req, res, next) => {
  try {
    const logs = await dal.listLogs({
      userId: req.query.user, type: req.query.type,
      from: req.query.from, to: req.query.to,
    });
    const enriched = [];
    for (const l of logs) {
      const user = l.user_id ? await dal.findUserById(l.user_id) : null;
      enriched.push({ ...l, username: user ? user.username : null });
    }
    return res.json({ logs: enriched });
  } catch (e) { return next(e); }
});

module.exports = router;
