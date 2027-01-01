import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  listCourses, listExams, listNotifications, listRegistrations, listRequests, listResources,
  markNotificationRead, extractError,
} from '../api.js';
import { isSafeInternalLink } from '../utils/notificationLink.js';
import { dispatchNotificationsRead } from '../utils/notificationEvents.js';

const ROLE_LABEL = { professor: 'استاد', student: 'دانشجو', guest: 'دانشجوی مهمان', admin: 'مدیر سامانه' };
const CATEGORY_LABEL = { book: 'کتاب', article: 'مقاله', notes: 'جزوه', video: 'ویدیو', other: 'سایر' };

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [courses, setCourses] = useState([]);
  const [resources, setResources] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [examCount, setExamCount] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [c, n, r] = await Promise.all([listCourses(), listNotifications(), listResources()]);
        if (cancelled) return;
        const courseList = c.results || [];
        setCourses(courseList);
        setNotifications(n.results || []);
        setResources(r.results || []);
        const exams = await Promise.all(
          courseList.map((course) => listExams(course.id).catch(() => ({ results: [] }))),
        );
        if (cancelled) return;
        setExamCount(exams.reduce((sum, e) => sum + (e.results || e || []).length, 0));
        if (user?.role === 'professor') {
          const mine = courseList.filter((x) => x.professor?.id === user.id || x.professor?.username === user.username);
          const reqs = await Promise.all(mine.map((x) => listRequests(x.id).catch(() => ({ results: [] }))));
          if (cancelled) return;
          setPendingRequests(reqs.reduce(
            (sum, x) => sum + (x.results || x || []).filter((req) => !req.status || req.status === 'pending').length,
            0,
          ));
        }
        if (user?.role === 'admin') {
          const regs = await listRegistrations().catch(() => ({ results: [] }));
          if (cancelled) return;
          setPendingRegistrations((regs.results || []).length);
        }
      } catch (err) {
        if (!cancelled) setError(extractError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [user?.role, user?.id, user?.username]);

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  // Same behaviour as the notifications page: clicking a preview item
  // marks it read and opens the place the event happened.
  async function onNotificationClick(n) {
    if (!n.is_read) {
      try {
        await markNotificationRead(n.id);
        setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
        // Tell Layout to refresh its unread badge right away.
        dispatchNotificationsRead();
      } catch (err) {
        setError(extractError(err));
      }
    }
    if (isSafeInternalLink(n.link)) navigate(n.link);
  }

  const isProfessor = user?.role === 'professor';
  const isAdmin = user?.role === 'admin';
  const unread = notifications.filter((n) => !n.is_read).length;
  const today = new Date().toLocaleDateString('fa-IR');
  const fourth = isAdmin
    ? { label: 'ثبت‌نام در انتظار تایید', value: pendingRegistrations, to: '/admin' }
    : isProfessor
      ? { label: 'درخواست عضویت در انتظار', value: pendingRequests, to: '/requests' }
      : { label: 'آزمون‌های پیش رو', value: examCount, to: '/exams' };

  return (
    <div>
      <h1 className="page-title">سلام، {user?.full_name || user?.username}</h1>
      <p className="muted">داشبورد {ROLE_LABEL[user?.role] || user?.role} · {today}</p>
      {error && <div className="alert error">{error}</div>}

      <div className="stats-grid">
        <Link className="stat-card" to="/courses">
          <div className="stat-num">{courses.length.toLocaleString('fa-IR')}</div>
          <div className="stat-label">{isProfessor ? 'دوره‌های من' : 'دوره‌های مجاز من'}</div>
        </Link>
        {user?.role !== 'guest' && (
          <Link className="stat-card" to="/library">
            <div className="stat-num">{resources.length.toLocaleString('fa-IR')}</div>
            <div className="stat-label">منابع کتابخانه</div>
          </Link>
        )}
        <Link className="stat-card" to="/notifications">
          <div className="stat-num">{unread.toLocaleString('fa-IR')}</div>
          <div className="stat-label">اعلان‌های خوانده‌نشده</div>
        </Link>
        <Link className="stat-card" to={fourth.to}>
          <div className="stat-num">{fourth.value.toLocaleString('fa-IR')}</div>
          <div className="stat-label">{fourth.label}</div>
        </Link>
      </div>

      {(isAdmin && pendingRegistrations > 0) && (
        <section className="card">
          <div className="section-head">
            <h2 className="section-title">کار در انتظار شما</h2>
            <Link to="/admin">مشاهده پنل مدیر</Link>
          </div>
          <p className="muted">{pendingRegistrations.toLocaleString('fa-IR')} ثبت‌نام در انتظار تایید مدیر است.</p>
        </section>
      )}
      {(isProfessor && pendingRequests > 0) && (
        <section className="card">
          <div className="section-head">
            <h2 className="section-title">کار در انتظار شما</h2>
            <Link to="/requests">مشاهده درخواست‌ها</Link>
          </div>
          <p className="muted">{pendingRequests.toLocaleString('fa-IR')} درخواست عضویت در دوره‌های شما در انتظار بررسی است.</p>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2 className="section-title">{isProfessor ? 'دوره‌های من' : 'دوره‌های من'}</h2>
          <Link to="/courses">همه دوره‌ها</Link>
        </div>
        {courses.length === 0 ? (
          <div className="empty-state">
            {isProfessor ? 'هنوز دوره‌ای نساخته‌اید.' : 'هنوز به هیچ دوره‌ای دسترسی ندارید؛ از صفحه دوره‌ها درخواست دسترسی ثبت کنید.'}
          </div>
        ) : (
          <div className="grid-2">
            {courses.slice(0, 4).map((c) => (
              <article className="card" key={c.id}>
                <h3><Link to={`/courses/${c.id}`}>{c.title}</Link></h3>
                <p className="muted clamp-2">{c.description || 'بدون توضیح'}</p>
                <p className="meta-line">استاد: {c.professor?.full_name || c.professor?.username || '—'}</p>
                <div className="card-actions">
                  <Link className="btn primary small" to={`/courses/${c.id}`}>مشاهده دوره</Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {user?.role !== 'guest' && (
      <section>
        <div className="section-head">
          <h2 className="section-title">تازه‌های کتابخانه</h2>
          <Link to="/library">همه منابع</Link>
        </div>
        {resources.length === 0 ? (
          <div className="empty-state">هنوز منبعی در کتابخانه ثبت نشده است.</div>
        ) : (
          <div className="grid-2">
            {resources.slice(0, 4).map((r) => (
              <article className="card" key={r.id}>
                <h3>{r.title} {r.category && <span className="badge">{CATEGORY_LABEL[r.category] || r.category}</span>}</h3>
                <p className="muted clamp-2">{r.description || r.author || 'بدون توضیح'}</p>
                <p className="meta-line">{r.author || 'نویسنده نامشخص'}</p>
              </article>
            ))}
          </div>
        )}
      </section>
      )}

      <section>
        <div className="section-head">
          <h2 className="section-title">آخرین اعلان‌ها</h2>
          <Link to="/notifications">همه اعلان‌ها</Link>
        </div>
        {notifications.length === 0 ? (
          <div className="empty-state">اعلانی ندارید.</div>
        ) : (
          <div className="stack">
            {notifications.slice(0, 3).map((n) => (
              <div
                className="row-card"
                key={n.id}
                onClick={() => onNotificationClick(n)}
                style={{ cursor: isSafeInternalLink(n.link) ? 'pointer' : 'default' }}
              >
                <strong>{n.title || ''}</strong>
                <p className="muted">{n.message || ''}</p>
                {n.created_at && <p className="meta-line">{new Date(n.created_at).toLocaleString('fa-IR')}</p>}
                {isSafeInternalLink(n.link) && <span className="badge">مشاهده ‹</span>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
