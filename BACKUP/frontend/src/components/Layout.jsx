import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import NotificationBell from './NotificationBell.jsx';

const ROLE_LABEL = { professor: 'استاد', student: 'دانشجو', guest: 'دانشجوی مهمان', admin: 'مدیر سامانه' };

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="layout">
      <header className="topbar">
        <Link className="brand" to="/">
          سامانه مدیریت آموزش و کتابخانه مجازی
        </Link>
        <nav className="main-nav">
          <NavLink to="/">داشبورد</NavLink>
          <NavLink to="/courses">دوره‌ها</NavLink>
          <NavLink to="/library">کتابخانه</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">پنل مدیر</NavLink>}
          <NavLink to="/profile">پروفایل</NavLink>
        </nav>
        <div className="topbar-side">
          <NotificationBell />
          <span className="user-chip">
            {user?.full_name || user?.username} ({ROLE_LABEL[user?.role] || user?.role})
          </span>
          <button className="btn small" onClick={onLogout}>خروج</button>
        </div>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">
        سامانه مدیریت آموزش، کورس‌ها و آزمون‌ها — پروژه درس مهندسی نرم‌افزار
      </footer>
    </div>
  );
}
