import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  listCourses, listRequests, approveRequest, rejectRequest, extractError,
} from '../api.js';

export default function Requests() {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    listCourses()
      .then(async (c) => {
        const mine = (c.results || []).filter((x) => x.professor?.id === user?.id || x.professor?.username === user?.username);
        const all = await Promise.all(
          mine.map(async (course) => {
            const r = await listRequests(course.id).catch(() => ({ results: [] }));
            return (r.results || r || []).map((req) => ({ ...req, course }));
          }),
        );
        setRequests(all.flat());
      })
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }

  useEffect(load, [user?.id, user?.username]);

  async function onDecide(req, approve) {
    setError('');
    setMessage('');
    try {
      if (approve) await approveRequest(req.course.id, req.id);
      else await rejectRequest(req.course.id, req.id);
      setMessage(approve ? 'درخواست تایید شد.' : 'درخواست رد شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;
  if (user?.role !== 'professor') {
    return <div className="empty-state">این صفحه فقط برای استاد است.</div>;
  }

  const pending = requests.filter((r) => !r.status || r.status === 'pending');

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">دسترسی و درخواست‌ها</h1>
        {pending.length > 0 && <span className="badge badge-count">{pending.length.toLocaleString('fa-IR')} در انتظار</span>}
      </div>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      {pending.length === 0 ? (
        <div className="empty-state">درخواست عضویت در انتظاری وجود ندارد.</div>
      ) : (
        <div className="stack">
          {pending.map((r) => (
            <article className="row-card" key={`${r.course.id}-${r.id}`}>
              <h3>{r.user?.full_name || r.user?.username || r.user}</h3>
              <p className="muted">
                درخواست عضویت در دوره <Link to={`/courses/${r.course.id}`}>{r.course.title}</Link>
                {r.requested_at ? ` · ${new Date(r.requested_at).toLocaleString('fa-IR')}` : ''}
              </p>
              <div className="card-actions">
                <button className="btn primary small" onClick={() => onDecide(r, true)}>تایید</button>
                <button className="btn danger small" onClick={() => onDecide(r, false)}>رد</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
