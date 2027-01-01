import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  getCourse, listMaterials, createMaterial, downloadMaterial, deleteMaterial,
  listRequests, approveRequest, rejectRequest, grantAccess,
  listExams, createExam, updateExam, deleteExam, listAttempts, examResult, extractError,
} from '../api.js';

function newQuestion() {
  return { text: '', qtype: 'mcq', options: ['', ''], correct_option: 0, points: 1 };
}

// Membership status codes come back from the API in English; show the
// Persian label (same wording as the model's choices).
const REQUEST_STATUS_LABEL = {
  pending: 'در انتظار بررسی',
  approved: 'تاییدشده',
  rejected: 'ردشده',
};

function toApiDateTime(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function CourseDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const isAdmin = user?.role === 'admin';
  const [course, setCourse] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [requests, setRequests] = useState([]);
  const [exams, setExams] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  // Only the course's own professor (or an admin) may delete a material;
  // other professors see no delete button for this course's materials.
  const canDeleteMaterial = isAdmin || (isProfessor && course?.professor?.id === user.id);

  const [matTitle, setMatTitle] = useState('');
  const [matText, setMatText] = useState('');
  const [matFile, setMatFile] = useState(null);
  const [matStatus, setMatStatus] = useState('published');

  const [grantUserId, setGrantUserId] = useState('');

  const [examTitle, setExamTitle] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examTimeLimit, setExamTimeLimit] = useState('');
  const [examPublished, setExamPublished] = useState(false);
  const [examAvailableFrom, setExamAvailableFrom] = useState('');
  const [examAvailableTo, setExamAvailableTo] = useState('');
  const [examQuestions, setExamQuestions] = useState([newQuestion()]);
  const [editingExamId, setEditingExamId] = useState(null);
  const [examHasAttempts, setExamHasAttempts] = useState(false);
  const [attempted, setAttempted] = useState({});
  const isStudent = user?.role === 'student' || user?.role === 'guest';
  // استاد مالک دوره یا مدیر سامانه می‌تواند آزمون را مدیریت کند؛
  // استادِ دوره دیگر و دانشجو نمی‌توانند.
  const canManageExam = (ex) =>
    isAdmin || (isProfessor && course?.professor?.id === user.id);

  function load() {
    setLoading(true);
    Promise.all([
      getCourse(id),
      listMaterials(id),
      listExams(id),
      ...(isProfessor ? [listRequests(id)] : []),
    ])
      .then(async ([c, m, e, r]) => {
        setCourse(c);
        setMaterials(m.results || m || []);
        const examList = e.results || e || [];
        setExams(examList);
        if (r) setRequests(r.results || r || []);
        // فقط برای دانشجو: بررسی می‌کنیم در کدام آزمون‌ها پیش‌تر شرکت کرده
        // تا به‌جای «شرکت در آزمون»، «مشاهده نتیجه» نشان داده شود.
        if (isStudent) {
          const results = await Promise.all(
            examList.map((ex) => examResult(ex.id).then(
              (res) => [ex.id, res],
              () => [ex.id, null],
            )),
          );
          setAttempted(Object.fromEntries(results.map(([eid, res]) => [eid, res])));
        }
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

  async function onDeleteMaterial(m) {
    setError('');
    setMessage('');
    if (!window.confirm(`محتوای «${m.title}» برای همیشه حذف شود؟`)) return;
    try {
      await deleteMaterial(id, m.id);
      setMessage('محتوا حذف شد.');
      load();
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

  function updateQuestion(i, patch) {
    setExamQuestions((qs) => qs.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));
  }

  function updateOption(qi, oi, value) {
    setExamQuestions((qs) =>
      qs.map((q, idx) =>
        idx === qi
          ? { ...q, options: q.options.map((o, j) => (j === oi ? value : o)) }
          : q,
      ),
    );
  }

  function resetExamForm() {
    setExamTitle('');
    setExamDesc('');
    setExamTimeLimit('');
    setExamPublished(false);
    setExamAvailableFrom('');
    setExamAvailableTo('');
    setExamQuestions([newQuestion()]);
    setEditingExamId(null);
    setExamHasAttempts(false);
  }

  function toLocalInput(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function onEditExam(ex) {
    setError('');
    setMessage('');
    setExamTitle(ex.title || '');
    setExamDesc(ex.description || '');
    setExamTimeLimit(ex.time_limit_minutes ? String(ex.time_limit_minutes) : '');
    setExamPublished(!!ex.is_published);
    setExamAvailableFrom(toLocalInput(ex.available_from));
    setExamAvailableTo(toLocalInput(ex.available_to));
    setExamQuestions(
      (ex.questions || []).map((q) => ({
        text: q.text || '',
        qtype: q.qtype || 'mcq',
        options: q.qtype === 'mcq' ? (q.options || ['', '']) : ['', ''],
        correct_option: q.correct_option ?? 0,
        points: q.points || 1,
      })),
    );
    setEditingExamId(ex.id);
    // اگر دانشجویی آزمون را شروع کرده باشد، پرسش‌ها دیگر قابل تغییر
    // نیستند (قانون بک‌اند)؛ فقط عنوان و سایر مشخصات ویرایش می‌شوند.
    try {
      const data = await listAttempts(ex.id);
      setExamHasAttempts((data.results || data || []).length > 0);
    } catch {
      setExamHasAttempts(false);
    }
  }

  function onCancelEdit() {
    resetExamForm();
  }

  async function onDeleteExam(ex) {
    setError('');
    setMessage('');
    if (!window.confirm(`آزمون «${ex.title}» برای همیشه حذف شود؟`)) return;
    try {
      await deleteExam(ex.id);
      setMessage('آزمون حذف شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onSubmitExam(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!examTitle.trim()) {
      setError('عنوان آزمون الزامی است.');
      return;
    }
    // Validate the questions before sending them to the server.
    // در حالت ویرایشِ آزمونی که دانشجویان شروع کرده‌اند، پرسش‌ها
    // ارسال نمی‌شوند و اعتبارسنجی پرسش‌ها هم لازم نیست.
    const sendQuestions = editingExamId === null || !examHasAttempts;
    if (sendQuestions) {
      for (let i = 0; i < examQuestions.length; i += 1) {
        const q = examQuestions[i];
        if (!q.text.trim()) {
          setError(`متن پرسش ${i + 1} خالی است.`);
          return;
        }
        if (q.qtype === 'mcq') {
          const options = q.options.map((o) => o.trim()).filter(Boolean);
          if (options.length < 2) {
            setError(`پرسش ${i + 1} باید دست‌کم دو گزینه داشته باشد.`);
            return;
          }
          if (q.correct_option < 0 || q.correct_option >= options.length) {
            setError(`گزینه صحیح پرسش ${i + 1} معتبر نیست.`);
            return;
          }
        }
      }
    }
    const payload = {
      title: examTitle.trim(),
      description: examDesc,
      is_published: examPublished,
    };
    if (sendQuestions) {
      payload.questions = examQuestions.map((q) =>
        q.qtype === 'mcq'
          ? {
              text: q.text.trim(),
              qtype: 'mcq',
              options: q.options.map((o) => o.trim()).filter(Boolean),
              correct_option: q.correct_option,
              points: Number(q.points) || 1,
            }
          : {
              text: q.text.trim(),
              qtype: 'descriptive',
              points: Number(q.points) || 1,
            },
      );
    }
    if (examTimeLimit) payload.time_limit_minutes = Number(examTimeLimit);
    const from = toApiDateTime(examAvailableFrom);
    const to = toApiDateTime(examAvailableTo);
    if (from) payload.available_from = from;
    if (to) payload.available_to = to;
    try {
      if (editingExamId !== null) {
        await updateExam(editingExamId, payload);
        setMessage('آزمون ویرایش شد.');
      } else {
        await createExam(id, payload);
        setMessage('آزمون ایجاد شد.');
      }
      resetExamForm();
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onTogglePublish(exam) {
    setError('');
    try {
      await updateExam(exam.id, { is_published: !exam.is_published });
      setMessage(exam.is_published ? 'آزمون از انتشار خارج شد.' : 'آزمون منتشر شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;
  if (!course) return <div className="alert error">{error || 'دوره یافت نشد.'}</div>;

  return (
    <div>
      <div className="page-head"><h1 className="page-title">{course.title}</h1></div>
      <p className="muted">{course.description || 'بدون توضیح'}</p>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <section className="form-card">
        <h3 className="section-title">محتوای آموزشی</h3>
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
                {m.attachments && m.attachments.length > 0 && (
                  <button
                    className="btn small"
                    onClick={() =>
                      onDownload(
                        m.id,
                        m.attachments[0].original_name || m.title,
                      )
                    }
                  >
                    دانلود فایل
                  </button>
                )}
                {canDeleteMaterial && (
                  <button className="btn small danger" onClick={() => onDeleteMaterial(m)}>حذف</button>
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
            <h3 className="section-title">درخواست‌های عضویت</h3>
            {requests.length === 0 ? (
              <p className="muted">درخواست در انتظاری وجود ندارد.</p>
            ) : (
              <ul className="list">
                {requests.map((r) => (
                  <li key={r.id}>
                    {r.user?.full_name || r.user?.username || r.user} — {REQUEST_STATUS_LABEL[r.status] || r.status}
                    <button className="btn small" onClick={() => onDecide(r.id, true)}>تایید</button>
                    <button className="btn small danger" onClick={() => onDecide(r.id, false)}>رد</button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={onGrant} className="subform">
              <h4>اعطای مستقیم دسترسی</h4>
              <label>
                شناسه کاربر
                <input value={grantUserId} onChange={(e) => setGrantUserId(e.target.value)} dir="ltr" />
              </label>
              <button className="btn" type="submit">اعطای دسترسی</button>
            </form>
          </section>
        </>
      )}

      {(isProfessor || isAdmin) && (
        <>
          <section className="card">
            <h3 className="section-title">{editingExamId !== null ? 'ویرایش آزمون' : 'ایجاد آزمون'}</h3>
            {editingExamId !== null && examHasAttempts && (
              <p className="muted">
                پس از شروع آزمون توسط دانشجویان، پرسش‌ها قابل تغییر نیستند؛
                عنوان، توضیحات، زمان و بازه همچنان قابل ویرایش‌اند.
              </p>
            )}
            <form onSubmit={onSubmitExam} className="form-grid" style={{gridTemplateColumns:"1fr"}}>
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
                انتشار فوری
                <select
                  value={examPublished ? 'yes' : 'no'}
                  onChange={(e) => setExamPublished(e.target.value === 'yes')}
                >
                  <option value="no">خیر — اول پیش‌نویس بماند</option>
                  <option value="yes">بله — بلافاصله منتشر شود</option>
                </select>
              </label>
              <label>
                بازه شرکت در آزمون (از) — اختیاری
                <input
                  type="datetime-local"
                  value={examAvailableFrom}
                  onChange={(e) => setExamAvailableFrom(e.target.value)}
                  dir="ltr"
                />
              </label>
              <label>
                بازه شرکت در آزمون (تا) — اختیاری
                <input
                  type="datetime-local"
                  value={examAvailableTo}
                  onChange={(e) => setExamAvailableTo(e.target.value)}
                  dir="ltr"
                />
              </label>

              <fieldset
                disabled={editingExamId !== null && examHasAttempts}
                style={{ border: 0, padding: 0, margin: 0 }}
              >
              <h4>پرسش‌ها</h4>
              {examQuestions.map((q, qi) => (
                <div className="form-card" key={qi}>
                  <label>
                    پرسش {qi + 1}
                    <input
                      value={q.text}
                      onChange={(e) => updateQuestion(qi, { text: e.target.value })}
                    />
                  </label>
                  <label>
                    نوع پرسش
                    <select
                      value={q.qtype}
                      onChange={(e) => updateQuestion(qi, { qtype: e.target.value })}
                    >
                      <option value="mcq">چهارگزینه‌ای</option>
                      <option value="descriptive">تشریحی</option>
                    </select>
                  </label>
                  {q.qtype === 'mcq' && (
                    <>
                      {q.options.map((opt, oi) => (
                        <label key={oi}>
                          گزینه {oi + 1}
                          <input
                            value={opt}
                            onChange={(e) => updateOption(qi, oi, e.target.value)}
                          />
                        </label>
                      ))}
                      <button
                        type="button"
                        className="btn small"
                        onClick={() =>
                          updateQuestion(qi, { options: [...q.options, ''] })
                        }
                      >
                        افزودن گزینه
                      </button>{' '}
                      <label>
                        گزینه صحیح
                        <select
                          value={q.correct_option}
                          onChange={(e) =>
                            updateQuestion(qi, { correct_option: Number(e.target.value) })
                          }
                        >
                          {q.options.map((_, oi) => (
                            <option key={oi} value={oi}>
                              گزینه {oi + 1}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  <label>
                    نمره
                    <input
                      type="number"
                      min="1"
                      dir="ltr"
                      value={q.points}
                      onChange={(e) =>
                        updateQuestion(qi, { points: Number(e.target.value) || 1 })
                      }
                    />
                  </label>
                  {examQuestions.length > 1 && (
                    <button
                      type="button"
                      className="btn small danger"
                      onClick={() =>
                        setExamQuestions((qs) => qs.filter((_, i) => i !== qi))
                      }
                    >
                      حذف این پرسش
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="btn"
                onClick={() => setExamQuestions((qs) => [...qs, newQuestion()])}
              >
                افزودن پرسش
              </button>{' '}
              </fieldset>
              <button className="btn primary" type="submit">
                {editingExamId !== null ? 'ذخیره تغییرات' : 'ایجاد آزمون'}
              </button>
              {editingExamId !== null && (
                <>
                  {' '}
                  <button className="btn" type="button" onClick={onCancelEdit}>
                    لغو ویرایش
                  </button>
                </>
              )}
            </form>
          </section>
        </>
      )}

      <section className="card">
        <h3 className="section-title">آزمون‌های دوره</h3>
        {exams.length === 0 ? (
          <p className="muted">آزمونی برای این دوره منتشر نشده است.</p>
        ) : (
          <ul className="list">
            {exams.map((ex) => (
              <li key={ex.id}>
                <strong>{ex.title}</strong>
                {ex.time_limit_minutes ? ` — ${ex.time_limit_minutes} دقیقه` : ''}
                {ex.available_from || ex.available_to ? (
                  <>
                    {' — '}
                    {ex.available_from
                      ? `از ${new Date(ex.available_from).toLocaleString('fa-IR')}`
                      : ''}
                    {ex.available_to
                      ? ` تا ${new Date(ex.available_to).toLocaleString('fa-IR')}`
                      : ''}
                  </>
                ) : null}
                {' '}
                <span className={`badge ${ex.is_published ? 'ok' : 'draft'}`}>
                  {ex.is_published ? 'منتشرشده' : 'پیش‌نویس'}
                </span>{' '}
                {isStudent && attempted[ex.id] && (
                  <Link className="btn small" to={`/exams/${ex.id}/take`}>مشاهده نتیجه</Link>
                )}
                {isStudent && !attempted[ex.id] && (
                  <Link className="btn small" to={`/exams/${ex.id}/take`}>شرکت در آزمون</Link>
                )}
                {isProfessor && (
                  <>
                    {' '}
                    <Link className="btn small" to={`/exams/${ex.id}/grade`}>تصحیح</Link>
                  </>
                )}
                {canManageExam(ex) && (
                  <>
                    {' '}
                    <button className="btn small" onClick={() => onTogglePublish(ex)}>
                      {ex.is_published ? 'لغو انتشار' : 'انتشار'}
                    </button>{' '}
                    <button className="btn small" onClick={() => onEditExam(ex)}>ویرایش</button>{' '}
                    <button className="btn small danger" onClick={() => onDeleteExam(ex)}>حذف</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
