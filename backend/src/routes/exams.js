'use strict';
/**
 * routes/exams.js — ماژول آزمون (برگرفته از دیاگرام توالی آزمون؛
 * در UC-01 تا UC-26 نبود و به‌عنوان ماژول اضافه پیاده شده است).
 *
 * جریان: استاد آزمون + سؤال تعریف می‌کند -> دانشجوی عضو دوره، فقط در
 * بازه زمانی و بدون تلاش قبلی، آزمون را شروع می‌کند (مهلت = شروع + مدت)
 * -> پاسخ‌ها ذخیره می‌شوند -> تحویل دستی یا خودکار با پایان وقت ->
 * چندگزینه‌ای خودکار تصحیح می‌شود؛ اگر سؤال تشریحی باشد وضعیت
 * «در انتظار تصحیح» می‌شود -> استاد تشریحی‌ها را نمره می‌دهد و نمره
 * نهایی ثبت می‌شود -> دانشجو نتیجه را می‌بیند.
 */
const express = require('express');
const dal = require('../dal');
const auth = require('../auth');

const router = express.Router();

function totalScore(questions) {
  return questions.reduce((sum, q) => sum + Number(q.score || 0), 0);
}

async function loadExam(req, res, next) {
  const exam = await dal.getExam(req.params.id);
  if (!exam) return res.status(404).json({ error: 'آزمون یافت نشد.' });
  req.exam = exam;
  return next();
}

async function loadCourseOfExam(req, res, next) {
  req.course = await dal.getCourse(req.exam.course_id);
  if (!req.course) return res.status(404).json({ error: 'دوره آزمون یافت نشد.' });
  return next();
}

/* استاد: تعریف آزمون همراه با سؤال‌ها */
router.post('/', auth.authRequired, auth.requireRole('professor'), async (req, res, next) => {
  try {
    const { course_id, title, description, start_at, end_at, duration_minutes, questions } = req.body || {};
    if (!course_id || !title || !start_at || !end_at) {
      return res.status(400).json({ error: 'دوره، عنوان، زمان شروع و زمان پایان آزمون الزامی‌اند.' });
    }
    const course = await dal.getCourse(course_id);
    if (!course) return res.status(404).json({ error: 'دوره یافت نشد.' });
    if (course.owner_id !== req.user.id) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند آزمون تعریف کند.' });
    if (new Date(end_at) <= new Date(start_at)) {
      return res.status(400).json({ error: 'زمان پایان باید بعد از زمان شروع باشد.' });
    }
    if (!Array.isArray(questions) || !questions.length) {
      return res.status(400).json({ error: 'آزمون باید حداقل یک سؤال داشته باشد.' });
    }
    for (const q of questions) {
      if (!q.text || !['mcq', 'descriptive'].includes(q.type)) {
        return res.status(400).json({ error: 'هر سؤال باید متن و نوع معتبر (چندگزینه‌ای یا تشریحی) داشته باشد.' });
      }
      if (q.type === 'mcq' && (!Array.isArray(q.options) || q.options.length < 2 || q.correct_option === undefined)) {
        return res.status(400).json({ error: 'سؤال چندگزینه‌ای باید حداقل دو گزینه و یک گزینه درست داشته باشد.' });
      }
    }
    const exam = await dal.createExam(
      { course_id, title, description, start_at, end_at, duration_minutes, created_by: req.user.id },
      questions
    );
    await auth.logActivity(req.user.id, 'exam_created', `آزمون «${title}» برای دوره «${course.title}» تعریف شد`);
    return res.status(201).json({ exam, total_score: totalScore(questions) });
  } catch (e) { return next(e); }
});

/* فهرست آزمون‌های یک دوره */
router.get('/course/:courseId', auth.authRequired, async (req, res, next) => {
  try {
    const course = await dal.getCourse(req.params.courseId);
    if (!course) return res.status(404).json({ error: 'دوره یافت نشد.' });
    const exams = await dal.listExamsByCourse(course.id);
    const enriched = [];
    for (const e of exams) {
      const attempt = req.user.role === 'student' ? await dal.findAttempt(e.id, req.user.id) : null;
      enriched.push({ ...e, my_attempt: attempt ? { id: attempt.id, status: attempt.status, score: attempt.score } : null });
    }
    return res.json({ exams: enriched });
  } catch (e) { return next(e); }
});

/* دانشجو: شروع آزمون — بررسی عضویت، بازه زمانی و نبود تلاش قبلی */
router.post('/:id/start', auth.authRequired, auth.requireRole('student'), loadExam, loadCourseOfExam, async (req, res, next) => {
  try {
    const now = new Date();
    if (!(await dal.isApprovedMember(req.exam.course_id, req.user.id))) {
      return res.status(403).json({ error: 'شرکت در آزمون فقط برای اعضای تأییدشده دوره ممکن است.' });
    }
    if (now < new Date(req.exam.start_at) || now > new Date(req.exam.end_at)) {
      return res.status(400).json({ error: 'آزمون خارج از بازه زمانی تعیین‌شده است.' });
    }
    const existing = await dal.findAttempt(req.exam.id, req.user.id);
    if (existing) {
      return res.status(409).json({ error: 'شما قبلاً در این آزمون شرکت کرده‌اید.' });
    }
    const deadline = new Date(Math.min(
      now.getTime() + req.exam.duration_minutes * 60 * 1000,
      new Date(req.exam.end_at).getTime()
    )).toISOString();
    const attempt = await dal.createAttempt({ exam_id: req.exam.id, student_id: req.user.id, deadline_at: deadline });
    const questions = await dal.getExamQuestions(req.exam.id, true);
    await auth.logActivity(req.user.id, 'exam_started', `آزمون «${req.exam.title}» شروع شد`);
    return res.status(201).json({
      attempt, questions,
      total_score: totalScore(questions),
      remaining_seconds: Math.floor((new Date(deadline) - now) / 1000),
    });
  } catch (e) { return next(e); }
});

/* دانشجو: ذخیره پاسخ یک سؤال (تا پایان مهلت) */
router.post('/:id/answer', auth.authRequired, auth.requireRole('student'), loadExam, async (req, res, next) => {
  try {
    const { question_id, selected_option, answer_text } = req.body || {};
    const attempt = await dal.findAttempt(req.exam.id, req.user.id);
    if (!attempt) return res.status(400).json({ error: 'ابتدا آزمون را شروع کنید.' });
    if (attempt.status !== 'in_progress') return res.status(409).json({ error: 'این آزمون قبلاً تحویل داده شده است.' });
    if (new Date() > new Date(attempt.deadline_at)) {
      await autoSubmit(attempt);
      return res.status(409).json({ error: 'وقت آزمون تمام شد؛ آزمون به‌صورت خودکار تحویل داده شد.' });
    }
    const questions = await dal.getExamQuestions(req.exam.id, false);
    if (!questions.some((q) => q.id === Number(question_id))) {
      return res.status(404).json({ error: 'سؤال یافت نشد.' });
    }
    const answer = await dal.saveAnswer(attempt.id, question_id, { selected_option, answer_text });
    return res.json({ answer });
  } catch (e) { return next(e); }
});

/** تصحیح خودکار چندگزینه‌ای + تعیین وضعیت نهایی تحویل. */
async function autoSubmit(attempt) {
  const questions = await dal.getExamQuestions(attempt.exam_id, false);
  const answers = await dal.listAttemptAnswers(attempt.id);
  const byQuestion = {};
  answers.forEach((a) => { byQuestion[a.question_id] = a; });
  let mcqScore = 0;
  let hasDescriptive = false;
  for (const q of questions) {
    if (q.type === 'descriptive') { hasDescriptive = true; continue; }
    const ans = byQuestion[q.id];
    if (ans && ans.selected_option !== null && ans.selected_option !== undefined && Number(ans.selected_option) === Number(q.correct_option)) {
      mcqScore += Number(q.score);
    }
  }
  if (hasDescriptive) {
    return dal.submitAttempt(attempt.id, { status: 'waiting_grading', mcq_score: mcqScore, score: null });
  }
  return dal.submitAttempt(attempt.id, { status: 'graded', mcq_score: mcqScore, score: mcqScore });
}

/* دانشجو: تحویل آزمون */
router.post('/:id/submit', auth.authRequired, auth.requireRole('student'), loadExam, async (req, res, next) => {
  try {
    const attempt = await dal.findAttempt(req.exam.id, req.user.id);
    if (!attempt) return res.status(400).json({ error: 'ابتدا آزمون را شروع کنید.' });
    if (attempt.status !== 'in_progress') return res.status(409).json({ error: 'این آزمون قبلاً تحویل داده شده است.' });
    const submitted = await autoSubmit(attempt);
    await auth.logActivity(req.user.id, 'exam_submitted', `آزمون «${req.exam.title}» تحویل داده شد`);
    return res.json({
      attempt: submitted,
      message: submitted.status === 'waiting_grading'
        ? 'آزمون تحویل داده شد؛ سؤال‌های تشریحی در انتظار تصحیح استاد هستند.'
        : `آزمون تحویل داده شد. نمره شما: ${submitted.score}`,
    });
  } catch (e) { return next(e); }
});

/* دانشجو: مشاهده نتیجه آزمون خود */
router.get('/:id/result', auth.authRequired, auth.requireRole('student'), loadExam, async (req, res, next) => {
  try {
    const attempt = await dal.findAttempt(req.exam.id, req.user.id);
    if (!attempt) return res.status(404).json({ error: 'شما در این آزمون شرکت نکرده‌اید.' });
    const questions = await dal.getExamQuestions(req.exam.id, false);
    const answers = await dal.listAttemptAnswers(attempt.id);
    return res.json({
      attempt,
      total_score: totalScore(questions),
      answers: answers.map((a) => {
        const q = questions.find((x) => x.id === a.question_id);
        return { ...a, question_text: q ? q.text : null, question_type: q ? q.type : null, question_score: q ? Number(q.score) : null };
      }),
    });
  } catch (e) { return next(e); }
});

/* استاد: فهرست تلاش‌های دانشجویان در یک آزمون */
router.get('/:id/attempts', auth.authRequired, auth.requireRole('professor'), loadExam, loadCourseOfExam, async (req, res, next) => {
  try {
    if (req.course.owner_id !== req.user.id) return res.status(403).json({ error: 'فقط استاد مالک دوره به تلاش‌ها دسترسی دارد.' });
    const attempts = await dal.listAttemptsForExam(req.exam.id);
    const enriched = [];
    for (const a of attempts) {
      const student = await dal.findUserById(a.student_id);
      enriched.push({ ...a, student: student ? dal.toPublic(student) : null, answers: await dal.listAttemptAnswers(a.id) });
    }
    return res.json({ attempts: enriched });
  } catch (e) { return next(e); }
});

/* استاد: تصحیح سؤال‌های تشریحی و ثبت نمره نهایی */
router.post('/attempts/:attemptId/grade', auth.authRequired, auth.requireRole('professor'), async (req, res, next) => {
  try {
    const { scores } = req.body || {}; // { questionId: score }
    if (!scores || typeof scores !== 'object') {
      return res.status(400).json({ error: 'نمره‌ها را ارسال کنید.' });
    }
    const attempt = await dal.getAttempt(req.params.attemptId);
    if (!attempt) return res.status(404).json({ error: 'تلاش یافت نشد.' });
    if (attempt.status !== 'waiting_grading') {
      return res.status(409).json({ error: 'این تلاش در وضعیت انتظار تصحیح نیست.' });
    }
    const exam = await dal.getExam(attempt.exam_id);
    const course = await dal.getCourse(exam.course_id);
    if (course.owner_id !== req.user.id) return res.status(403).json({ error: 'فقط استاد مالک دوره می‌تواند تصحیح کند.' });
    const questions = await dal.getExamQuestions(exam.id, false);
    const descriptive = questions.filter((q) => q.type === 'descriptive');
    for (const q of descriptive) {
      const s = scores[String(q.id)];
      if (s === undefined || Number(s) < 0 || Number(s) > Number(q.score)) {
        return res.status(400).json({ error: `نمره سؤال «${q.text.slice(0, 40)}…» باید بین ۰ تا ${q.score} باشد.` });
      }
      await dal.gradeAnswer(attempt.id, q.id, Number(s));
    }
    const answers = await dal.listAttemptAnswers(attempt.id);
    const byQuestion = {};
    answers.forEach((a) => { byQuestion[a.question_id] = a; });
    let finalScore = Number(attempt.mcq_score || 0);
    for (const q of descriptive) finalScore += Number(byQuestion[q.id] ? byQuestion[q.id].score || 0 : 0);
    const graded = await dal.setAttemptScore(attempt.id, finalScore);
    await auth.logActivity(req.user.id, 'exam_graded', `آزمون «${exam.title}» برای دانشجو تصحیح شد؛ نمره نهایی ${finalScore}`);
    return res.json({ attempt: graded, message: `نمره نهایی ثبت شد: ${finalScore} از ${totalScore(questions)}` });
  } catch (e) { return next(e); }
});

module.exports = router;
