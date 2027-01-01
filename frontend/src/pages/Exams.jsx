import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  listCourses, listExams, examResult, updateExam, deleteExam, extractError,
} from '../api.js';

// فهرست آزمون‌های همه دوره‌هایی که کاربر به آن‌ها دسترسی دارد.
export default function Exams() {
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const isAdmin = user?.role === 'admin';
  const isStudent = user?.role === 'student' || user?.role === 'guest';
  const [exams, setExams] = useState([]);
  const [attempted, setAttempted] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  // استاد مالک دوره یا مدیر سامانه می‌تواند آزمون را مدیریت کند؛
  // استادِ دوره دیگر و دانشجو نمی‌توانند.
  const canManage = (ex) =>
    isAdmin || (isProfessor && ex.course.professor?.id === user.id);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const c = await listCourses();
        const courseList = c.results || [];
        const all = await Promise.all(
          courseList.map(async (course) => {
            const e = await listExams(course.id).catch(() => ({ results: [] }));
            return (e.results || e || []).map((ex) => ({ ...ex, course }));
          }),
        );
        const flat = all.flat();
        if (cancelled) return;
        setExams(flat);
        // فقط برای دانشجو: بررسی می‌کنیم در کدام آزمون‌ها پیش‌تر شرکت کرده
        // تا به‌جای «شرکت در آزمون»، «مشاهده نتیجه» نشان داده شود.
        if (isStudent) {
          const results = await Promise.all(
            flat.map((ex) => examResult(ex.id).then(
              (r) => [ex.id, r],
              () => [ex.id, null],
            )),
          );
          if (!cancelled) {
            setAttempted(Object.fromEntries(results.map(([id, r]) => [id, r])));
          }
        }
      } catch (err) {
        if (!cancelled) setError(extractError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  async function onTogglePublish(ex) {
    setError('');
    try {
      await updateExam(ex.id, { is_published: !ex.is_published });
      setMessage(ex.is_published ? 'آزمون از انتشار خارج شد.' : 'آزمون منتشر شد.');
      setExams((list) => list.map((x) => (x.id === ex.id ? { ...x, is_published: !x.is_published } : x)));
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onDelete(ex) {
    setError('');
    if (!window.confirm(`آزمون «${ex.title}» برای همیشه حذف شود؟`)) return;
    try {
      await deleteExam(ex.id);
      setMessage('آزمون حذف شد.');
      setExams((list) => list.filter((x) => x.id !== ex.id));
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <div>
      <div className="page-head"><h1 className="page-title">آزمون‌ها</h1></div>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      {exams.length === 0 ? (
        <div className="empty-state">آزمونی برای دوره‌های شما منتشر نشده است.</div>
      ) : (
        <div className="stack">
          {exams.map((ex) => (
            <article className="row-card" key={ex.id}>
              <div className="section-head">
                <h3>{ex.title}</h3>
                <span className={`badge ${ex.is_published ? 'ok' : 'draft'}`}>
                  {ex.is_published ? 'منتشرشده' : 'پیش‌نویس'}
                </span>
              </div>
              <p className="muted clamp-2">{ex.description || ''}</p>
              <p className="meta-line">
                دوره: {ex.course.title}
                {ex.time_limit_minutes ? ` · ${ex.time_limit_minutes.toLocaleString('fa-IR')} دقیقه` : ''}
                {ex.available_from ? ` · از ${new Date(ex.available_from).toLocaleString('fa-IR')}` : ''}
                {ex.available_to ? ` · تا ${new Date(ex.available_to).toLocaleString('fa-IR')}` : ''}
              </p>
              <div className="card-actions">
                {isStudent && attempted[ex.id] && (
                  <Link className="btn primary small" to={`/exams/${ex.id}/take`}>مشاهده نتیجه</Link>
                )}
                {isStudent && !attempted[ex.id] && (
                  <Link className="btn primary small" to={`/exams/${ex.id}/take`}>شرکت در آزمون</Link>
                )}
                {isProfessor && (
                  <Link className="btn small" to={`/exams/${ex.id}/grade`}>تصحیح</Link>
                )}
                {canManage(ex) && (
                  <>
                    <button className="btn small" onClick={() => onTogglePublish(ex)}>
                      {ex.is_published ? 'لغو انتشار' : 'انتشار'}
                    </button>
                    <button className="btn small danger" onClick={() => onDelete(ex)}>حذف</button>
                  </>
                )}
                <Link className="btn small" to={`/courses/${ex.course.id}`}>صفحه دوره</Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
