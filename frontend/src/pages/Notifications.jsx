import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getVapidPublicKey, listNotifications, markNotificationRead,
  subscribePush, unsubscribePush, extractError,
} from '../api.js';
import { isSafeInternalLink } from '../utils/notificationLink.js';
import { isPushSupported, urlBase64ToUint8Array } from '../utils/webpush.js';

export default function Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  // Web Push (exam events only): 'unsupported' | 'checking' |
  // 'subscribed' | 'unsubscribed' | 'denied'.
  const [pushState, setPushState] = useState('checking');
  const [pushMsg, setPushMsg] = useState('');

  useEffect(() => {
    if (!isPushSupported()) {
      setPushState('unsupported');
      return;
    }
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setPushState(sub ? 'subscribed' : 'unsubscribed'))
      .catch(() => setPushState('unsubscribed'));
  }, []);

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

  // Clicking a notification marks it read and opens the place the event
  // happened (the course page, the exam, …). Notifications without a
  // safe internal link just stay on this page.
  async function onOpen(n) {
    await onRead(n);
    if (isSafeInternalLink(n.link)) navigate(n.link);
  }

  // System notifications (Web Push) — exam events only. The browser asks
  // for permission, subscribes with the server's VAPID public key, and
  // the subscription is saved on the backend for this user.
  async function onEnablePush() {
    setPushMsg('');
    try {
      if (Notification.permission === 'denied') {
        setPushState('denied');
        setPushMsg('دسترسی به اعلان‌ها در مرورگر رد شده است؛ از تنظیمات سایت مرورگر آن را فعال کنید.');
        return;
      }
      if (Notification.permission === 'default') {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setPushState('denied');
          setPushMsg('برای دریافت اعلان سیستم باید اجازه اعلان را بدهید.');
          return;
        }
      }
      const { public_key } = await getVapidPublicKey();
      const registration = await navigator.serviceWorker.register('/sw.js');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(public_key),
      });
      await subscribePush(subscription.toJSON());
      setPushState('subscribed');
      setPushMsg('اعلان‌های سیستم برای آزمون‌ها فعال شد.');
    } catch (err) {
      setPushMsg(extractError(err) || 'فعال‌سازی اعلان سیستم انجام نشد.');
    }
  }

  async function onDisablePush() {
    setPushMsg('');
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPushState('unsubscribed');
      setPushMsg('اعلان‌های سیستم خاموش شد.');
    } catch (err) {
      setPushMsg(extractError(err) || 'خاموش کردن اعلان سیستم انجام نشد.');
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

      <section className="card">
        <h3>اعلان‌های سیستم (فقط آزمون‌ها)</h3>
        <p className="muted">
          وقتی آزمون جدیدی منتشر شود یا نمره آزمونت ثبت شود، حتی اگر سایت باز نباشد،
          اعلان روی سیستم می‌آید. بقیه اعلان‌ها فقط داخل خود سایت نشان داده می‌شوند.
        </p>
        {pushState === 'unsupported' && (
          <p className="muted">مرورگر شما اعلان سیستم را پشتیبانی نمی‌کند.</p>
        )}
        {pushState === 'checking' && <p className="muted">در حال بررسی…</p>}
        {pushState === 'subscribed' && (
          <button className="btn" type="button" onClick={onDisablePush}>
            خاموش کردن اعلان‌های سیستم
          </button>
        )}
        {(pushState === 'unsubscribed' || pushState === 'denied') && (
          <button className="btn primary" type="button" onClick={onEnablePush}>
            فعال‌سازی اعلان‌های سیستم (فقط آزمون‌ها)
          </button>
        )}
        {pushMsg && <p className="muted">{pushMsg}</p>}
      </section>

      {notifications.length === 0 ? (
        <div className="empty-state">اعلانی ندارید.</div>
      ) : (
        <div className="stack">
          {notifications.map((n) => (
            <article
              className="row-card"
              key={n.id}
              onClick={() => onOpen(n)}
              style={{ cursor: isSafeInternalLink(n.link) ? 'pointer' : 'default' }}
            >
              <div className="section-head">
                <h3>{n.title || ''}</h3>
                {!n.is_read && <span className="badge warn">جدید</span>}
                {isSafeInternalLink(n.link) && <span className="badge">مشاهده ‹</span>}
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
