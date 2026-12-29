import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { listCourses, listNotifications, extractError } from '../api.js';

const ROLE_LABEL = { professor: 'استاد', student: 'دانشجو', guest: 'دانشجوی مهمان', admin: 'مدیر سامانه' };

export default function Dashboard() {
  const { user } = useAuth();
  const [courses, setCourses] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([listCourses(), listNotifications()])
      .then(([c, n]) => {
        setCourses(c.results || []);
        setNotifications((n.results || []).slice(0, 5));
      })
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  const isProfessor = user?.role === 'professor';
  const isAdmin = user?.role === 'admin';
  const unread = notifications.filter((n) => !n.is_read).length;

  return (
    <div>
      <h2>داشبورد</h2>
      <p className="muted">
        خوش آمدید، {user?.full_name || user?.username} ({ROLE_LABEL[user?.role] || user?.role})
      </p>
      {error && <div className="alert error">{error}</div>}

      <div className="grid">
        <section className="card">
          <h3>{isProfessor ? 'کورس‌های من' : 'کورس‌های مجاز من'}</h3>
          {courses.length === 0 ? (
            <p className="muted">
              {isProfessor
                ? 'هنوز کورسی نساخته‌اید.'
                : 'هنوز به هیچ کورسی دسترسی ندارید؛ از صفحه دوره‌ها درخواست دسترسی ثبت کنید.'}
            </p>
          ) : (
            <ul className="list">
              {courses.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <Link to={`/courses/${c.id}`}>{c.title}</Link>
                </li>
              ))}
            </ul>
          )}
          <Link className="btn" to="/courses">
            {isProfessor ? 'مدیریت کورس‌ها' : 'مشاهده همه دوره‌ها'}
          </Link>
        </section>

        <section className="card">
          <h3>اعلان‌ها {unread > 0 && <span className="badge">{unread} خوانده‌نشده</span>}</h3>
          {notifications.length === 0 ? (
            <p className="muted">اعلانی ندارید.</p>
          ) : (
            <ul className="list">
              {notifications.map((n) => (
                <li key={n.id} className={n.is_read ? 'muted' : ''}>
                  {n.message || n.title}
                </li>
              ))}
            </ul>
          )}
        </section>

        {!isProfessor && !isAdmin && (
          <section className="card">
            <h3>آزمون‌های پیش رو</h3>
            <p className="muted">
              آزمون‌های هر کورس در صفحه همان کورس نمایش داده می‌شوند. برای شرکت در آزمون،
              ابتدا وارد صفحه کورس شوید.
            </p>
            <Link className="btn" to="/courses">رفتن به دوره‌ها</Link>
          </section>
        )}

        {isAdmin && (
          <section className="card">
            <h3>مدیریت سامانه</h3>
            <p className="muted">
              مدیریت کاربران، تأیید ثبت‌نام، مدیریت دوره‌ها، نظارت بر منابع و
              مشاهده گزارش فعالیت‌ها.
            </p>
            <Link className="btn primary" to="/admin">رفتن به پنل مدیر</Link>
          </section>
        )}
      </div>
    </div>
  );
}
