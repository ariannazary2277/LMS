import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  listCourses, listDiscoverableCourses, createCourse, requestAccess, extractError,
} from '../api.js';

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export default function Courses() {
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const isAdmin = user?.role === 'admin';
  const [courses, setCourses] = useState([]);
  const [discoverable, setDiscoverable] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [query, setQuery] = useState('');

  function load() {
    setLoading(true);
    listCourses()
      .then((data) => setCourses(data.results || []))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
    if (!isProfessor && !isAdmin) {
      listDiscoverableCourses()
        .then((data) => setDiscoverable(data.results || []))
        .catch(() => setDiscoverable([]));
    }
  }

  useEffect(load, []);

  async function onCreate(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!title.trim()) {
      setError('عنوان دوره الزامی است.');
      return;
    }
    try {
      await createCourse({ title: title.trim(), description });
      setTitle('');
      setDescription('');
      setMessage('دوره با موفقیت ایجاد شد.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onRequest(id) {
    setError('');
    setMessage('');
    try {
      await requestAccess(id);
      setMessage('درخواست دسترسی ثبت شد و در انتظار تایید استاد است.');
      load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  const q = query.trim();
  const visibleCourses = q ? courses.filter((c) => c.title.includes(q)) : courses;
  const visibleDiscoverable = q ? discoverable.filter((c) => c.title.includes(q)) : discoverable;

  return (
    <div>
      <div className="page-head"><h1 className="page-title">دوره‌ها</h1></div>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <div className="search-form" style={{ marginBottom: '1rem' }}>
        <div className="search-wrap">
          <span className="search-icon"><SearchIcon /></span>
          <input
            className="search-input"
            placeholder="جست‌وجوی دوره…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {isProfessor && (
        <section className="form-card">
          <h3>ایجاد دوره جدید</h3>
          <form onSubmit={onCreate}>
            <label>
              <span>عنوان دوره</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              <span>توضیحات</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </label>
            <button className="btn primary" type="submit">ایجاد دوره</button>
          </form>
        </section>
      )}

      <p className="muted">
        فهرست زیر فقط شامل دوره‌هایی است که به آن‌ها دسترسی دارید
        {isProfessor ? ' (دوره‌های خودتان)' : ''}.
      </p>
      {visibleCourses.length === 0 ? (
        <div className="empty-state">دوره‌ای یافت نشد.</div>
      ) : (
        <div className="grid">
          {visibleCourses.map((c) => (
            <article className="card" key={c.id}>
              <h3>
                <Link to={`/courses/${c.id}`}>{c.title}</Link>{' '}
                <span className={`badge ${c.is_active ? 'ok' : 'danger'}`}>{c.is_active ? 'فعال' : 'غیرفعال'}</span>
              </h3>
              <p className="muted clamp-2">{c.description || 'بدون توضیح'}</p>
              <p className="meta-line">استاد: {c.professor?.full_name || c.professor?.username || '—'}</p>
              <div className="card-actions">
                <Link className="btn primary small" to={`/courses/${c.id}`}>مشاهده دوره</Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {!isProfessor && !isAdmin && visibleDiscoverable.length > 0 && (
        <>
          <div className="section-head" style={{ marginTop: '1.5rem' }}>
            <h2 className="section-title">دوره‌های دیگر — درخواست دسترسی</h2>
          </div>
          <p className="muted">
            این دوره‌ها را هنوز ندارید؛ با درخواست دسترسی، پس از تایید استاد به
            آن‌ها اضافه می‌شوید.
          </p>
          <div className="grid">
            {visibleDiscoverable.map((c) => (
              <article className="card" key={c.id}>
                <h3>{c.title}</h3>
                <p className="muted clamp-2">{c.description || 'بدون توضیح'}</p>
                <p className="meta-line">استاد: {c.professor?.full_name || c.professor?.username || '—'}</p>
                <div className="card-actions">
                  <button className="btn primary small" onClick={() => onRequest(c.id)}>
                    درخواست دسترسی
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
