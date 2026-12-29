import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  listCourses, listDiscoverableCourses, createCourse, requestAccess, extractError,
} from '../api.js';

export default function Courses() {
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const [courses, setCourses] = useState([]);
  const [discoverable, setDiscoverable] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  function load() {
    setLoading(true);
    listCourses()
      .then((data) => setCourses(data.results || []))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
    if (!isProfessor) {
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
      setError('عنوان کورس الزامی است.');
      return;
    }
    try {
      await createCourse({ title: title.trim(), description });
      setTitle('');
      setDescription('');
      setMessage('کورس با موفقیت ایجاد شد.');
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

  return (
    <div>
      <h2>دوره‌ها</h2>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      {isProfessor && (
        <section className="card">
          <h3>ایجاد کورس جدید</h3>
          <form onSubmit={onCreate}>
            <label>
              عنوان کورس
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              توضیحات
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </label>
            <button className="btn primary" type="submit">ایجاد کورس</button>
          </form>
        </section>
      )}

      <p className="muted">
        فهرست زیر فقط شامل کورس‌هایی است که به آن‌ها دسترسی دارید
        {isProfessor ? ' (کورس‌های خودتان)' : ''}.
      </p>
      {courses.length === 0 ? (
        <p className="muted">کورسی یافت نشد.</p>
      ) : (
        <div className="grid">
          {courses.map((c) => (
            <article className="card" key={c.id}>
              <h3>
                <Link to={`/courses/${c.id}`}>{c.title}</Link>
              </h3>
              <p className="muted">{c.description || 'بدون توضیح'}</p>
            </article>
          ))}
        </div>
      )}

      {!isProfessor && discoverable.length > 0 && (
        <>
          <h3>کورس‌های دیگر — درخواست دسترسی</h3>
          <p className="muted">
            این کورس‌ها را هنوز ندارید؛ با درخواست دسترسی، پس از تایید استاد به
            آن‌ها اضافه می‌شوید.
          </p>
          <div className="grid">
            {discoverable.map((c) => (
              <article className="card" key={c.id}>
                <h3>{c.title}</h3>
                <p className="muted">{c.description || 'بدون توضیح'}</p>
                <p className="muted">استاد: {c.professor?.full_name || c.professor?.username || '—'}</p>
                <button className="btn" onClick={() => onRequest(c.id)}>
                  درخواست دسترسی
                </button>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
