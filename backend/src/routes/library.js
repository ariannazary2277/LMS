'use strict';
/**
 * routes/library.js — کتابخانه مجازی (UC-18 تا UC-23).
 * منابع ارسالی پیش‌فرض در وضعیت «در انتظار بررسی» قرار می‌گیرند و
 * فقط پس از تأیید مدیر در فهرست عمومی دیده می‌شوند.
 */
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const dal = require('../dal');
const auth = require('../auth');

const router = express.Router();
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB || 20);
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /\.(pdf|doc|docx|ppt|pptx|xls|xlsx|txt|zip|epub|png|jpg|jpeg)$/i.test(file.originalname);
    cb(ok ? null : new Error('نوع فایل مجاز نیست.'), ok);
  },
});

/* UC-18 — ارسال منبع (دانشجو یا استاد) */
router.post('/resources', auth.authRequired, auth.requireRole('student', 'professor'), upload.single('file'), async (req, res, next) => {
  try {
    const { title, description, category } = req.body || {};
    if (!title) return res.status(400).json({ error: 'عنوان منبع الزامی است.' });
    const resource = await dal.createResource({ title, description, category, sender_id: req.user.id });
    if (req.file) {
      await dal.addResourceFile(resource.id, {
        file_name: req.file.originalname, file_path: req.file.path,
        file_type: req.file.mimetype, size_bytes: req.file.size,
      });
    }
    await auth.logActivity(req.user.id, 'resource_submitted', `منبع «${title}» ارسال شد و در انتظار بررسی قرار گرفت`);
    return res.status(201).json({ resource, message: 'منبع ثبت شد و در انتظار بررسی مدیر قرار گرفت.' });
  } catch (e) { return next(e); }
});

/* UC-19/UC-20 — مشاهده و جست‌وجوی منابع (فقط منابع فعال برای کاربران عادی) */
router.get('/resources', auth.authRequired, async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const resources = await dal.listResources({
      q: req.query.q, category: req.query.category,
      status: isAdmin ? req.query.status : undefined,
      includeAll: isAdmin,
    });
    const enriched = [];
    for (const r of resources) {
      const sender = await dal.findUserById(r.sender_id);
      enriched.push({ ...r, sender_name: sender ? sender.full_name : null, files: await dal.listResourceFiles(r.id) });
    }
    return res.json({ resources: enriched });
  } catch (e) { return next(e); }
});

router.get('/resources/:id', auth.authRequired, async (req, res, next) => {
  try {
    const resource = await dal.getResource(req.params.id);
    if (!resource) return res.status(404).json({ error: 'منبع یافت نشد.' });
    if (resource.status !== 'active' && req.user.role !== 'admin' && resource.sender_id !== req.user.id) {
      return res.status(403).json({ error: 'این منبع هنوز فعال نشده است.' });
    }
    const sender = await dal.findUserById(resource.sender_id);
    return res.json({
      resource: { ...resource, sender_name: sender ? sender.full_name : null, files: await dal.listResourceFiles(resource.id) },
      moderation: await dal.listModeration(resource.id),
    });
  } catch (e) { return next(e); }
});

/* UC-21 — دانلود فایل منبع (فقط منابع فعال؛ شمارنده دانلود افزایش می‌یابد) */
router.get('/resources/:id/download', auth.authRequired, async (req, res, next) => {
  try {
    const resource = await dal.getResource(req.params.id);
    if (!resource) return res.status(404).json({ error: 'منبع یافت نشد.' });
    if (resource.status !== 'active' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'این منبع فعال نیست.' });
    }
    const files = await dal.listResourceFiles(resource.id);
    if (!files.length) return res.status(404).json({ error: 'این منبع فایل قابل دانلودی ندارد.' });
    const file = files[0];
    if (!fs.existsSync(file.file_path)) return res.status(404).json({ error: 'فایل روی سرور یافت نشد.' });
    await dal.incrementDownloads(resource.id);
    await auth.logActivity(req.user.id, 'resource_downloaded', `فایل منبع «${resource.title}» دانلود شد`);
    return res.download(file.file_path, file.file_name);
  } catch (e) { return next(e); }
});

/* UC-22 — فهرست نظارت بر منابع (مدیر) */
router.get('/moderation', auth.authRequired, auth.requireRole('admin'), async (req, res, next) => {
  try {
    const resources = await dal.listResources({ includeAll: true, status: req.query.status });
    const enriched = [];
    for (const r of resources) {
      const sender = await dal.findUserById(r.sender_id);
      enriched.push({ ...r, sender_name: sender ? sender.full_name : null });
    }
    return res.json({ resources: enriched });
  } catch (e) { return next(e); }
});

/* UC-22/UC-23 — تأیید / رد / غیرفعال‌سازی منبع (مدیر؛ تصمیم در سابقه نظارت ثبت می‌شود) */
async function moderate(req, res, next, action, newStatus) {
  try {
    const resource = await dal.getResource(req.params.id);
    if (!resource) return res.status(404).json({ error: 'منبع یافت نشد.' });
    const updated = await dal.setResourceStatus(resource.id, newStatus);
    await dal.addModeration({ resource_id: resource.id, admin_id: req.user.id, action, reason: (req.body || {}).reason });
    await auth.logActivity(req.user.id, `resource_${action}`, `منبع «${resource.title}» ${action === 'approve' ? 'تأیید' : action === 'reject' ? 'رد' : 'غیرفعال'} شد`);
    return res.json({ resource: updated });
  } catch (e) { return next(e); }
}

router.post('/resources/:id/approve', auth.authRequired, auth.requireRole('admin'), (req, res, next) => moderate(req, res, next, 'approve', 'active'));
router.post('/resources/:id/reject', auth.authRequired, auth.requireRole('admin'), (req, res, next) => moderate(req, res, next, 'reject', 'inactive'));
router.post('/resources/:id/deactivate', auth.authRequired, auth.requireRole('admin'), (req, res, next) => moderate(req, res, next, 'deactivate', 'inactive'));
router.post('/resources/:id/reactivate', auth.authRequired, auth.requireRole('admin'), (req, res, next) => moderate(req, res, next, 'reactivate', 'active'));

module.exports = router;
