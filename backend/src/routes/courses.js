'use strict';
/**
 * routes/courses.js — مدیریت دوره‌ها و عضویت (UC-08 تا UC-17).
 * فقط استاد مالک دوره می‌تواند آن را ویرایش/حذف کند و مطالبش را مدیریت کند؛
 * فقط اعضای تأییدشده مطالب منتشرشده را می‌بینند.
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
    const ok = /\.(pdf|doc|docx|ppt|pptx|xls|xlsx|txt|zip|png|jpg|jpeg|mp4)$/i.test(file.originalname);
    cb(ok ? null : new Error('نوع فایل مجاز نیست.'), ok);
  },
});

function isOwner(req, course) {
  return course.owner_id === req.user.id;
}

async function loadCourse(req, res, next) {
  const course = await dal.getCourse(req.params.id);
  if (!course) return res.status(404).json({ error: 'دوره یافت نشد.' });
  req.course = course;
  return next();
}

/* فهرست دوره‌ها (برای همه کاربران واردشده) */
router.get('/', auth.authRequired, async (req, res, next) => {
  try {
    const courses = await dal.listCourses({ q: req.query.q, status: req.query.status });
    const mine = req.user.role === 'student' ? await dal.listMembershipsForStudent(req.user.id) : [];
    const mineByCourse = {};
    mine.forEach((m) => { mineByCourse[m.course_id] = m.status; });
    return res.json({ courses: courses.map((c) => ({ ...c, my_membership: mineByCourse[c.id] || null })) });
  } catch (e) { return next(e); }
});

/* UC-08 — ایجاد دوره (استاد) */
router.post('/', auth.authRequired, auth.requireRole('professor'), async (req, res, next) => {
  try {
    const { title, description, schedule } = req.body || {};
    if (!title) return res.status(400).json({ error: 'عنوان دوره الزامی است.' });
    const course = await dal.createCourse({ title, description, schedule, owner_id: req.user.id });
    await auth.logActivity(req.user.id, 'course_created', `دوره «${title}» ایجاد شد`);
    return res.status(201).json({ course });
  } catch (e) { return next(e); }
});

router.get('/:id', auth.authRequired, loadCourse, async (req, res, next) => {
  try {
    const membership = req.user.role === 'student'
      ? await dal.findMembership(req.course.id, req.user.id) : null;
    const memberCount = await dal.countApprovedMembers(req.course.id);
    return res.json({ course: req.course, my_membership: membership ? membership.status : null, member_count: memberCount });
  } catch (e) { return next(e); }
});

/* UC-09 — ویرایش دوره (فقط مالک) */
router.put('/:id', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند آن را ویرایش کند.' });
    const updated = await dal.updateCourse(req.course.id, req.body || {});
    await auth.logActivity(req.user.id, 'course_updated', `دوره «${updated.title}» ویرایش شد`);
    return res.json({ course: updated });
  } catch (e) { return next(e); }
});

/* UC-10 — حذف دوره؛ اگر عضو دارد، به‌جای حذف فیزیکی غیرفعال می‌شود */
router.delete('/:id', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند آن را حذف کند.' });
    const members = await dal.countApprovedMembers(req.course.id);
    if (members > 0) {
      const deactivated = await dal.setCourseStatus(req.course.id, 'inactive');
      await auth.logActivity(req.user.id, 'course_deactivated', `دوره «${req.course.title}» به‌علت داشتن ${members} عضو، غیرفعال شد`);
      return res.json({ course: deactivated, message: 'دوره عضو داشت؛ به‌جای حذف، غیرفعال شد.' });
    }
    await dal.deleteCourse(req.course.id);
    await auth.logActivity(req.user.id, 'course_deleted', `دوره «${req.course.title}» حذف شد`);
    return res.json({ message: 'دوره حذف شد.' });
  } catch (e) { return next(e); }
});

/* UC-11 — درخواست عضویت (دانشجو؛ حداکثر یک درخواست فعال برای هر دوره) */
router.post('/:id/join', auth.authRequired, auth.requireRole('student'), loadCourse, async (req, res, next) => {
  try {
    if (req.course.status !== 'active') return res.status(400).json({ error: 'این دوره غیرفعال است.' });
    const existing = await dal.findMembership(req.course.id, req.user.id);
    if (existing && existing.status === 'approved') {
      return res.status(409).json({ error: 'شما قبلاً عضو این دوره هستید.' });
    }
    if (existing && existing.status === 'pending') {
      return res.status(409).json({ error: 'درخواست عضویت شما در انتظار بررسی است.' });
    }
    const membership = await dal.createMembership(req.course.id, req.user.id);
    await auth.logActivity(req.user.id, 'membership_requested', `درخواست عضویت در دوره «${req.course.title}» ثبت شد`);
    return res.status(201).json({ membership, message: 'درخواست عضویت ثبت شد و در انتظار بررسی استاد است.' });
  } catch (e) { return next(e); }
});

/* UC-12 — مشاهده درخواست‌های عضویت دوره‌های استاد */
router.get('/:id/requests', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره به درخواست‌ها دسترسی دارد.' });
    const requests = await dal.listMembershipsForCourse(req.course.id, req.query.status);
    const enriched = [];
    for (const r of requests) {
      const student = await dal.findUserById(r.student_id);
      enriched.push({ ...r, student: student ? dal.toPublic(student) : null });
    }
    return res.json({ requests: enriched });
  } catch (e) { return next(e); }
});

/* UC-13/UC-14 — تأیید / رد درخواست عضویت */
router.post('/:id/requests/:reqId/approve', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند درخواست را تأیید کند.' });
    const decided = await dal.decideMembership(req.params.reqId, 'approved');
    if (!decided) return res.status(409).json({ error: 'این درخواست قبلاً تعیین تکلیف شده است.' });
    await auth.logActivity(req.user.id, 'membership_approved', `درخواست عضویت در دوره «${req.course.title}» تأیید شد`);
    return res.json({ membership: decided });
  } catch (e) { return next(e); }
});

router.post('/:id/requests/:reqId/reject', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند درخواست را رد کند.' });
    const decided = await dal.decideMembership(req.params.reqId, 'rejected', (req.body || {}).reason);
    if (!decided) return res.status(409).json({ error: 'این درخواست قبلاً تعیین تکلیف شده است.' });
    await auth.logActivity(req.user.id, 'membership_rejected', `درخواست عضویت در دوره «${req.course.title}» رد شد`);
    return res.json({ membership: decided });
  } catch (e) { return next(e); }
});

/* UC-15 — مشاهده مطالب دوره (فقط اعضای تأییدشده؛ استاد مالک و مدیر همه را می‌بینند) */
router.get('/:id/materials', auth.authRequired, loadCourse, async (req, res, next) => {
  try {
    const owner = isOwner(req, req.course);
    const admin = req.user.role === 'admin';
    const member = req.user.role === 'student' ? await dal.isApprovedMember(req.course.id, req.user.id) : false;
    if (!owner && !admin && !member) {
      return res.status(403).json({ error: 'مشاهده مطالب فقط برای اعضای تأییدشده دوره ممکن است.' });
    }
    const materials = await dal.listMaterials(req.course.id, owner || admin);
    const withFiles = [];
    for (const m of materials) {
      withFiles.push({ ...m, attachments: await dal.listAttachments(m.id) });
    }
    return res.json({ materials: withFiles });
  } catch (e) { return next(e); }
});

/* UC-16 — انتشار مطلب آموزشی (استاد مالک؛ پیش‌نویس یا منتشرشده) */
router.post('/:id/materials', auth.authRequired, auth.requireRole('professor'), loadCourse, upload.single('file'), async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند مطلب منتشر کند.' });
    const { title, text, status } = req.body || {};
    if (!title || !text) return res.status(400).json({ error: 'عنوان و متن مطلب الزامی‌اند.' });
    if (status && !['draft', 'published'].includes(status)) {
      return res.status(400).json({ error: 'وضعیت مطلب نامعتبر است.' });
    }
    const material = await dal.createMaterial({ course_id: req.course.id, title, text, status: status || 'draft' });
    if (req.file) {
      await dal.addAttachment(material.id, {
        file_name: req.file.originalname, file_path: req.file.path,
        file_type: req.file.mimetype, size_bytes: req.file.size,
      });
    }
    await auth.logActivity(req.user.id, 'material_created', `مطلب «${title}» در دوره «${req.course.title}» ثبت شد`);
    return res.status(201).json({ material: { ...material, attachments: await dal.listAttachments(material.id) } });
  } catch (e) { return next(e); }
});

/* UC-17 — ویرایش / حذف مطلب */
router.put('/:id/materials/:materialId', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند مطالب را مدیریت کند.' });
    const material = await dal.getMaterial(req.params.materialId);
    if (!material || material.course_id !== req.course.id) return res.status(404).json({ error: 'مطلب یافت نشد.' });
    const updated = await dal.updateMaterial(material.id, req.body || {});
    return res.json({ material: updated });
  } catch (e) { return next(e); }
});

router.delete('/:id/materials/:materialId', auth.authRequired, auth.requireRole('professor'), loadCourse, async (req, res, next) => {
  try {
    if (!isOwner(req, req.course)) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند مطالب را مدیریت کند.' });
    const material = await dal.getMaterial(req.params.materialId);
    if (!material || material.course_id !== req.course.id) return res.status(404).json({ error: 'مطلب یافت نشد.' });
    await dal.deleteMaterial(material.id);
    await auth.logActivity(req.user.id, 'material_deleted', `مطلب «${material.title}» حذف شد`);
    return res.json({ message: 'مطلب حذف شد.' });
  } catch (e) { return next(e); }
});

module.exports = router;
