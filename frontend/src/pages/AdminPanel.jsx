import { useEffect, useState } from 'react';
import {
  decideRegistration,
  extractError,
  listAdminCourses,
  listAdminLogs,
  listAdminUsers,
  listModeration,
  listRegistrations,
  moderateResource,
  deleteResource,
  setCourseActive,
  setUserActive,
} from '../api.js';

const ROLE_LABEL = {
  professor: 'استاد',
  student: 'دانشجو',
  guest: 'دانشجوی مهمان',
  admin: 'مدیر سامانه',
};
const STATUS_LABEL = { pending: 'در انتظار بررسی', approved: 'تأییدشده', rejected: 'ردشده' };
const CATEGORY_LABEL = { book: 'کتاب', article: 'مقاله', notes: 'جزوه', video: 'ویدیو', other: 'سایر' };

const TABS = [
  { key: 'users', label: 'کاربران' },
  { key: 'registrations', label: 'تأیید ثبت‌نام' },
  { key: 'courses', label: 'دوره‌ها' },
  { key: 'moderation', label: 'نظارت بر منابع' },
  { key: 'logs', label: 'گزارش فعالیت‌ها' },
];

export default function AdminPanel() {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [courses, setCourses] = useState([]);
  const [moderation, setModeration] = useState([]);
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState('');

  async function load() {
    setError('');
    setMessage('');
    try {
      const [u, r, c, m, l] = await Promise.all([
        listAdminUsers(),
        listRegistrations(),
        listAdminCourses(),
        listModeration(),
        listAdminLogs(),
      ]);
      setUsers(u.results || []);
      setRegistrations(r.results || []);
      setCourses(c.results || []);
      setModeration(m.results || []);
      setLogs(l.results || []);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(fn, okMsg) {
    setError('');
    setMessage('');
    try {
      await fn();
      setMessage(okMsg);
      await load();
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <div>
      <div className="page-head"><h1 className="page-title">پنل مدیر سامانه</h1></div>
      <p className="muted">
        مدیریت کاربران، تأیید ثبت‌نام، مدیریت دوره‌ها، نظارت بر منابع کتابخانه و
        مشاهده گزارش فعالیت‌ها (UC-24 تا UC-26، UC-06/UC-07، UC-22/UC-23).
      </p>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`btn ${tab === t.key ? 'primary' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.key === 'registrations' && registrations.length > 0 && (
              <span className="badge badge-count">{registrations.length.toLocaleString('fa-IR')}</span>
            )}
            {t.key === 'moderation' &&
              moderation.filter((r) => r.status === 'pending').length > 0 && (
                <span className="badge badge-count">
                  {moderation.filter((r) => r.status === 'pending').length.toLocaleString('fa-IR')}
                </span>
              )}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <section className="card">
          <h3>کاربران</h3>
          {users.length === 0 ? (
            <p className="muted">کاربری ثبت نشده است.</p>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead>
                <tr>
                  <th>نام کاربری</th>
                  <th>نام</th>
                  <th>نقش</th>
                  <th>وضعیت</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.username}</td>
                    <td>{u.full_name || '—'}</td>
                    <td>{ROLE_LABEL[u.role] || u.role}</td>
                    <td>{u.is_active ? 'فعال' : 'غیرفعال'}</td>
                    <td>
                      <button
                        className="btn small"
                        onClick={() =>
                          run(
                            () => setUserActive(u.id, !u.is_active),
                            u.is_active ? 'کاربر غیرفعال شد.' : 'کاربر فعال شد.'
                          )
                        }
                      >
                        {u.is_active ? 'غیرفعال کردن' : 'فعال کردن'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      )}

      {tab === 'registrations' && (
        <section className="card">
          <h3>تأیید ثبت‌نام</h3>
          <p className="muted">
            این بخش فقط وقتی کاربرد دارد که سیاست تأیید مدیر فعال باشد
            (ADMIN_APPROVAL_REQUIRED=true)؛ در حالت پیش‌فرض ثبت‌نام آزاد است و
            این فهرست خالی می‌ماند.
          </p>
          {registrations.length === 0 ? (
            <p className="muted">درخواستی در انتظار بررسی نیست.</p>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead>
                <tr>
                  <th>نام کاربری</th>
                  <th>نام</th>
                  <th>نقش</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {registrations.map((u) => (
                  <tr key={u.id}>
                    <td>{u.username}</td>
                    <td>{u.full_name || '—'}</td>
                    <td>{ROLE_LABEL[u.role] || u.role}</td>
                    <td>
                      <button
                        className="btn small primary"
                        onClick={() => run(() => decideRegistration(u.id, 'approve'), 'ثبت‌نام تأیید شد.')}
                      >
                        تأیید
                      </button>{' '}
                      <button
                        className="btn small"
                        onClick={() => run(() => decideRegistration(u.id, 'reject'), 'ثبت‌نام رد شد.')}
                      >
                        رد
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      )}

      {tab === 'courses' && (
        <section className="card">
          <h3>دوره‌ها</h3>
          {courses.length === 0 ? (
            <p className="muted">دوره‌ای ثبت نشده است.</p>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead>
                <tr>
                  <th>عنوان</th>
                  <th>استاد</th>
                  <th>وضعیت</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id}>
                    <td>{c.title}</td>
                    <td>{c.professor?.username || c.professor || '—'}</td>
                    <td>{c.is_active ? 'فعال' : 'غیرفعال'}</td>
                    <td>
                      <button
                        className="btn small"
                        onClick={() =>
                          run(
                            () => setCourseActive(c.id, !c.is_active),
                            c.is_active ? 'دوره غیرفعال شد.' : 'دوره فعال شد.'
                          )
                        }
                      >
                        {c.is_active ? 'غیرفعال کردن' : 'فعال کردن'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      )}

      {tab === 'moderation' && (
        <section className="card">
          <h3>نظارت بر منابع کتابخانه</h3>
          <label>
            دلیل اقدام (اختیاری)
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="دلیل تأیید/رد/غیرفعال‌سازی…" />
          </label>
          {moderation.length === 0 ? (
            <p className="muted">منبعی برای بررسی نیست.</p>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead>
                <tr>
                  <th>عنوان</th>
                  <th>نویسنده</th>
                  <th>دسته</th>
                  <th>وضعیت</th>
                  <th>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {moderation.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td>{r.author || '—'}</td>
                    <td>{CATEGORY_LABEL[r.category] || r.category || '—'}</td>
                    <td>{STATUS_LABEL[r.status] || r.status}</td>
                    <td>
                      {r.status === 'pending' && (
                        <>
                          <button
                            className="btn small primary"
                            onClick={() => run(() => moderateResource(r.id, 'approve', reason), 'منبع تأیید شد.')}
                          >
                            تأیید
                          </button>{' '}
                          <button
                            className="btn small"
                            onClick={() => run(() => moderateResource(r.id, 'reject', reason), 'منبع رد شد.')}
                          >
                            رد
                          </button>{' '}
                        </>
                      )}
                      {r.is_active ? (
                        <button
                          className="btn small"
                          onClick={() => run(() => moderateResource(r.id, 'deactivate', reason), 'منبع غیرفعال شد.')}
                        >
                          غیرفعال‌سازی
                        </button>
                      ) : (
                        <button
                          className="btn small"
                          onClick={() => run(() => moderateResource(r.id, 'reactivate', reason), 'منبع فعال شد.')}
                        >
                          فعال‌سازی مجدد
                        </button>
                      )}{' '}
                      <button
                        className="btn small danger"
                        onClick={() => {
                          if (window.confirm(`منبع «${r.title}» برای همیشه حذف شود؟`)) {
                            run(() => deleteResource(r.id), 'منبع حذف شد.');
                          }
                        }}
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      )}

      {tab === 'logs' && (
        <section className="card">
          <h3>گزارش فعالیت‌ها</h3>
          {logs.length === 0 ? (
            <p className="muted">هنوز فعالیتی ثبت نشده است.</p>
          ) : (
            <div className="table-wrap"><table className="table">
              <thead>
                <tr>
                  <th>زمان</th>
                  <th>کاربر</th>
                  <th>رویداد</th>
                  <th>جزئیات</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td dir="ltr">{new Date(l.created_at).toLocaleString('fa-IR')}</td>
                    <td>{l.user || '—'}</td>
                    <td>{l.action}</td>
                    <td>{l.details || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>
      )}
    </div>
  );
}
