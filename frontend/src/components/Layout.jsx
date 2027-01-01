import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  listCourses, listNotifications, listRegistrations, listRequests,
} from '../api.js';
import { NOTIFICATIONS_READ_EVENT } from '../utils/notificationEvents.js';

const ROLE_LABEL = { professor: 'استاد', student: 'دانشجو', guest: 'دانشجوی مهمان', admin: 'مدیر سامانه' };

function Icon({ name }) {
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (name) {
    case 'dashboard':
      return (<svg {...common}><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></svg>);
    case 'courses':
      return (<svg {...common}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>);
    case 'library':
      return (<svg {...common}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>);
    case 'exams':
      return (<svg {...common}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>);
    case 'requests':
      return (<svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg>);
    case 'admin':
      return (<svg {...common}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>);
    case 'notifications':
      return (<svg {...common}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>);
    case 'back':
      // Chevron pointing right: in this RTL interface, "back" is rightward.
      return (<svg {...common}><path d="M9 18l6-6-6-6" /></svg>);
    case 'profile':
    default:
      return (<svg {...common}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>);
  }
}

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [pendingRequests, setPendingRequests] = useState(0);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);
  // Layout lives for the whole logged-in session, so the badge loader
  // guards its state updates with this ref instead of a per-effect flag.
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; }, []);

  const loadBadges = useCallback(async () => {
    try {
      const n = await listNotifications();
      if (aliveRef.current) setUnread((n.results || []).filter((x) => !x.is_read).length);
    } catch { /* اعلان‌ها اختیاری‌اند */ }
    if (user?.role === 'admin') {
      try {
        const r = await listRegistrations();
        if (aliveRef.current) setPendingRegistrations((r.results || []).length);
      } catch { /* فقط مدیر */ }
    }
    if (user?.role === 'professor') {
      try {
        const c = await listCourses();
        const mine = (c.results || []).filter((x) => x.professor?.id === user.id || x.professor?.username === user.username);
        const all = await Promise.all(mine.map((x) => listRequests(x.id).catch(() => ({ results: [] }))));
        const count = all.reduce(
          (sum, r) => sum + (r.results || r || []).filter((req) => !req.status || req.status === 'pending').length,
          0,
        );
        if (aliveRef.current) setPendingRequests(count);
      } catch { /* فقط استاد */ }
    }
  }, [user?.role, user?.id, user?.username]);

  // Reload badges when the user or the route changes, and whenever a
  // notification is marked read anywhere in the app (the badge must
  // clear the moment a notification is opened, without a page refresh).
  useEffect(() => { loadBadges(); }, [loadBadges, location.pathname]);
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_READ_EVENT, loadBadges);
    return () => window.removeEventListener(NOTIFICATIONS_READ_EVENT, loadBadges);
  }, [loadBadges]);

  async function onLogout() {
    await logout();
    navigate('/login');
  }

  function onBack() {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  }

  const role = user?.role;
  const code = user?.student_number || user?.teacher_code || '';
  const initial = (user?.full_name || user?.username || '?').trim().charAt(0);

  const items = [
    { to: '/', label: 'داشبورد', icon: 'dashboard', show: true, end: true },
    { to: '/courses', label: role === 'guest' ? 'دوره‌های مجاز' : 'دوره‌ها', icon: 'courses', show: true },
    { to: '/library', label: 'کتابخانه', icon: 'library', show: role !== 'guest' },
    { to: '/exams', label: 'آزمون‌ها', icon: 'exams', show: true },
    { to: '/requests', label: 'دسترسی و درخواست‌ها', icon: 'requests', show: role === 'professor', badge: pendingRequests },
    { to: '/admin', label: 'پنل مدیر', icon: 'admin', show: role === 'admin', badge: pendingRegistrations },
    { to: '/notifications', label: 'اعلان‌ها', icon: 'notifications', show: true, badge: unread },
    { to: '/profile', label: 'پروفایل', icon: 'profile', show: true },
  ].filter((i) => i.show);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-card">
          <div className="sidebar-user">
            <span className="avatar" aria-hidden="true">{initial}</span>
            <div>
              <div className="sidebar-name">{user?.full_name || user?.username}</div>
              <div className="sidebar-meta">
                {ROLE_LABEL[role] || role}
                {code ? ` · ${code}` : ''}
              </div>
            </div>
          </div>
          <nav className="sidebar-nav">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className="nav-item">
                <Icon name={item.icon} />
                <span className="nav-label">{item.label}</span>
                {item.badge > 0 && (
                  <span className="badge badge-count">{item.badge.toLocaleString('fa-IR')}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <button className="sidebar-logout" onClick={onLogout}>خروج از حساب</button>
        </div>
      </aside>

      <main className="app-main">
        <div className="mobile-header">
          <div className="who">
            {user?.full_name || user?.username}
            <small>{ROLE_LABEL[role] || role}{code ? ` · ${code}` : ''}</small>
          </div>
          <button className="btn" onClick={onBack}>
            <Icon name="back" />
            بازگشت
          </button>
        </div>
        {children}
      </main>

      <nav className="tabbar" aria-label="ناوبری اصلی">
        {items.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className="tab-item">
            <Icon name={item.icon} />
            <span>{item.label}</span>
            {item.badge > 0 && (
              <span className="tab-dot">{item.badge.toLocaleString('fa-IR')}</span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
