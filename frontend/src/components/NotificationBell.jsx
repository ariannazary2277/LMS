import { useEffect, useRef, useState } from 'react';
import { listNotifications, markNotificationRead, extractError } from '../api.js';
import { dispatchNotificationsRead } from '../utils/notificationEvents.js';

export default function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef(null);

  function load() {
    listNotifications()
      .then((data) => setNotifications(data.results || []))
      .catch((err) => setError(extractError(err)));
  }

  useEffect(load, []);

  useEffect(() => {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const unread = notifications.filter((n) => !n.is_read).length;

  async function onRead(n) {
    if (n.is_read) return;
    try {
      await markNotificationRead(n.id);
      setNotifications((list) =>
        list.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)),
      );
      // Tell Layout to refresh its unread badge right away.
      dispatchNotificationsRead();
    } catch (err) {
      setError(extractError(err));
    }
  }

  return (
    <div className="bell" ref={ref}>
      <button
        className="bell-btn"
        onClick={() => {
          setOpen((o) => !o);
          load();
        }}
        aria-label="اعلان‌ها"
      >
        اعلان‌ها
        {unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <div className="bell-dropdown">
          {error && <div className="alert error">{error}</div>}
          {notifications.length === 0 ? (
            <p className="muted">اعلانی ندارید.</p>
          ) : (
            <ul className="list">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={n.is_read ? 'muted' : 'unread'}
                  onClick={() => onRead(n)}
                >
                  <strong>{n.title || ''}</strong>
                  <span>{n.message || ''}</span>
                  {n.created_at && (
                    <small className="muted">{new Date(n.created_at).toLocaleString('fa-IR')}</small>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
