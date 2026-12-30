import { useEffect, useState } from 'react';
import { listNotifications, markNotificationRead, extractError } from '../api.js';

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    listNotifications()
      .then((data) => setNotifications(data.results || []))
      .catch((err) => setError(extractError(err)))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  async function onRead(n) {
    if (n.is_read) return;
    try {
      await markNotificationRead(n.id);
      setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    } catch (err) {
      setError(extractError(err));
    }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  const unread = notifications.filter((n) => !n.is_read).length;

  return (
    <div>
      <div className="page-head">
        <h1 className="page-title">اعلان‌ها</h1>
        {unread > 0 && <span className="badge badge-count">{unread.toLocaleString('fa-IR')} خوانده‌نشده</span>}
      </div>
      {error && <div className="alert error">{error}</div>}
      {notifications.length === 0 ? (
        <div className="empty-state">اعلانی ندارید.</div>
      ) : (
        <div className="stack">
          {notifications.map((n) => (
            <article className="row-card" key={n.id} onClick={() => onRead(n)} style={{ cursor: n.is_read ? 'default' : 'pointer' }}>
              <div className="section-head">
                <h3>{n.title || ''}</h3>
                {!n.is_read && <span className="badge warn">جدید</span>}
              </div>
              <p className="muted">{n.message || ''}</p>
              {n.created_at && <p className="meta-line">{new Date(n.created_at).toLocaleString('fa-IR')}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
