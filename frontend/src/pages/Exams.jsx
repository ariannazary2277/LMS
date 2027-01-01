import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { listCourses, listExams, extractError } from '../api.js';

// فهرست آزمون‌های همه دوره‌هایی که کاربر به آن‌ها دسترسی دارد.
export default function Exams() {
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const [exams, setExams] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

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
        if (!cancelled) setExams(all.flat());
      } catch (err) {
        if (!cancelled) setError(extractError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <div>
      <div className="page-head"><h1 className="page-title">آزمون‌ها</h1></div>
      {error && <div className="alert error">{error}</div>}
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
                <Link className="btn primary small" to={`/exams/${ex.id}/take`}>شرکت در آزمون</Link>
                {isProfessor && (
                  <Link className="btn small" to={`/exams/${ex.id}/grade`}>تصحیح</Link>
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
