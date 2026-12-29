import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  getCourse, listMaterials, createMaterial, downloadMaterial,
  listRequests, approveRequest, rejectRequest, grantAccess,
  listExams, createExam, extractError,
} from '../api.js';

export default function CourseDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const [course, setCourse] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [requests, setRequests] = useState([]);
  const [exams, setExams] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const [matTitle, setMatTitle] = useState('');
  const [matText, setMatText] = useState('');
  const [matFile, setMatFile] = useState(null);
  const [matStatus, setMatStatus] = useState('published');

  const [grantUserId, setGrantUserId] = useState('');

  const [examTitle, setExamTitle] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examTimeLimit, setExamTimeLimit] = useState('');
  const [examQuestions, setExamQuestions] = useState('');

  function load() {
    setLoading(true);
    Promise.all([
      getCourse(id),
      listMaterials(id),
      listExams(id),
      ...(isProfessor ? [listRequests(id)] : []),
    ])
      .then(([c, m, e, r]) => {
        setCourse(c);
        setMaterials(m.results || m || []);
        setExams(e.results || e || []);
        if (r) setRequests(r.results || r || []);
      })
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }

  useEffect(load, [id, isProfessor]);

  async function onCreateMaterial(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!matTitle.trim()) {
      setError('عنوان محتوا الزامی است.');
      return;
    }
    const fd = new FormData();
    fd.append('title', matTitle.trim());
    if (matText) fd.append('text', matText);
    fd.append('status', matStatus);
    if (matFile) fd.append('file', matFile);
    try {
      await createMaterial(id, fd);
      setMatTitle('');
      setMatText('');
      setMatFile(null);
      setMessage('محتوا ثبت شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onDownload(mid, filename) {
    try {
      const res = await downloadMaterial(id, mid);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'material';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onDecide(reqId, approve) {
    setError('');
    try {
      if (approve) await approveRequest(id, reqId);
      else await rejectRequest(id, reqId);
      setMessage(approve ? 'درخواست تایید شد.' : 'درخواست رد شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onGrant(e) {
    e.preventDefault();
    setError('');
    if (!grantUserId.trim()) {
      setError('شناسه کاربر را وارد کنید.');
      return;
    }
    try {
      await grantAccess(id, grantUserId.trim());
      setGrantUserId('');
      setMessage('دسترسی اعطا شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onCreateExam(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!examTitle.trim()) {
      setError('عنوان آزمون الزامی است.');
      return;
    }
    let questions = [];
    try {
      questions = examQuestions.trim() ? JSON.parse(examQuestions) : [];
    } catch {
      setError('فرمت JSON پرسش‌ها نامعتبر است.');
      return;
    }
    const payload = {
      title: examTitle.trim(),
      description: examDesc,
      questions,
    };
    if (examTimeLimit) payload.time_limit_minutes = Number(examTimeLimit);
    try {
      await createExam(id, payload);
      setExamTitle('');
      setExamDesc('');
      setExamTimeLimit('');
      setExamQuestions('');
      setMessage('آزمون ایجاد شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;
  if (!course) return <div className="alert error">{error || 'کورس یافت نشد.'}</div>;

  return (
    <div>
      <h2>{course.title}</h2>
      <p className="muted">{course.description || 'بدون توضیح'}</p>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <section className="card">
        <h3>محتوای آموزشی</h3>
        {materials.length === 0 ? (
          <p className="muted">هنوز محتوایی ثبت نشده است.</p>
        ) : (
          <ul className="list">
            {materials.map((m) => (
              <li key={m.id}>
                <strong>{m.title}</strong>{' '}
                <span className={`badge ${m.status === 'published' ? 'ok' : 'draft'}`}>
                  {m.status === 'published' ? 'منتشرشده' : 'پیش‌نویس'}
                </span>
                {m.text && <p className="muted">{m.text}</p>}
                {m.file && (
                  <button className="btn small" onClick={() => onDownload(m.id, m.title)}>
                    دانلود فایل
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {isProfessor && (
          <form onSubmit={onCreateMaterial} className="subform">
            <h4>افزودن محتوا</h4>
            <label>
              عنوان
              <input value={matTitle} onChange={(e) => setMatTitle(e.target.value)} />
            </label>
            <label>
              متن
              <textarea value={matText} onChange={(e) => setMatText(e.target.value)} rows={2} />
            </label>
            <label>
              فایل
              <input type="file" onChange={(e) => setMatFile(e.target.files?.[0] || null)} />
            </label>
            <label>
              وضعیت
              <select value={matStatus} onChange={(e) => setMatStatus(e.target.value)}>
                <option value="published">منتشرشده</option>
                <option value="draft">پیش‌نویس</option>
              </select>
            </label>
            <button className="btn primary" type="submit">ثبت محتوا</button>
          </form>
        )}
      </section>

      {isProfessor && (
        <>
          <section className="card">
            <h3>درخواست‌های عضویت</h3>
            {requests.length === 0 ? (
              <p className="muted">درخواست در انتظاری وجود ندارد.</p>
            ) : (
              <ul className="list">
                {requests.map((r) => (
                  <li key={r.id}>
                    {r.user?.full_name || r.user?.username || r.user} — {r.status}
                    <button className="btn small" onClick={() => onDecide(r.id, true)}>تایید</button>
                    <button className="btn small danger" onClick={() => onDecide(r.id, false)}>رد</button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={onGrant} className="subform">
              <h4>اعطای مستقیم دسترسی</h4>
              <label>
                شناسه کاربر (user id)
                <input value={grantUserId} onChange={(e) => setGrantUserId(e.target.value)} dir="ltr" />
              </label>
              <button className="btn" type="submit">اعطای دسترسی</button>
            </form>
          </section>

          <section className="card">
            <h3>ایجاد آزمون</h3>
            <form onSubmit={onCreateExam}>
              <label>
                عنوان آزمون
                <input value={examTitle} onChange={(e) => setExamTitle(e.target.value)} />
              </label>
              <label>
                توضیحات
                <textarea value={examDesc} onChange={(e) => setExamDesc(e.target.value)} rows={2} />
              </label>
              <label>
                محدودیت زمانی (دقیقه) — قابلیت تکمیلی
                <input
                  type="number"
                  min="1"
                  value={examTimeLimit}
                  onChange={(e) => setExamTimeLimit(e.target.value)}
                  dir="ltr"
                />
              </label>
              <label>
                پرسش‌ها (JSON) — هر پرسش: text، نوع qtype با مقدار mcq یا descriptive، گزینه‌ها و شماره گزینه صحیح (correct_option، از صفر)
                <textarea
                  value={examQuestions}
                  onChange={(e) => setExamQuestions(e.target.value)}
                  rows={5}
                  dir="ltr"
                  placeholder='[{"text": "…", "qtype": "mcq", "options": ["الف", "ب"], "correct_option": 0, "points": 1}, {"text": "…", "qtype": "descriptive", "points": 5}]'
                />
              </label>
              <button className="btn primary" type="submit">ایجاد آزمون</button>
            </form>
          </section>
        </>
      )}

      <section className="card">
        <h3>آزمون‌های کورس</h3>
        {exams.length === 0 ? (
          <p className="muted">آزمونی برای این کورس منتشر نشده است.</p>
        ) : (
          <ul className="list">
            {exams.map((ex) => (
              <li key={ex.id}>
                <strong>{ex.title}</strong>
                {ex.time_limit_minutes ? ` — ${ex.time_limit_minutes} دقیقه` : ''}
                {' '}
                <Link className="btn small" to={`/exams/${ex.id}/take`}>شرکت در آزمون</Link>
                {isProfessor && (
                  <Link className="btn small" to={`/exams/${ex.id}/grade`}>تصحیح</Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
