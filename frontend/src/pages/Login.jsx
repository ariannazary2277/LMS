import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { extractError } from '../api.js';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('نام کاربری و رمز عبور را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(extractError(err) || 'نام کاربری یا رمز عبور نامعتبر است.');
    } finally {
      setBusy(false);
    }
  }

  function fillDemo(u) {
    setUsername(u);
    setPassword('123456');
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>سامانه مدیریت آموزش و کتابخانه مجازی</h1>
        <p className="muted">برای ورود، نام کاربری و رمز عبور خود را وارد کنید.</p>
        {error && <div className="alert error">{error}</div>}
        <form onSubmit={onSubmit}>
          <label>
            نام کاربری
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />
          </label>
          <label>
            رمز عبور
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          <button className="btn primary block" type="submit" disabled={busy}>
            {busy ? 'در حال ورود…' : 'ورود'}
          </button>
        </form>
        <div className="auth-links">
          <Link to="/register">ثبت‌نام</Link>
          <Link to="/forgot">فراموشی رمز عبور</Link>
        </div>
        <div className="demo-box">
          <strong>حساب‌های آزمایشی</strong>
          <p className="muted">رمز عبور همه حساب‌ها: 123456</p>
          <div className="demo-list">
            <button type="button" onClick={() => fillDemo('admin')}>admin — مدیر</button>
            <button type="button" onClick={() => fillDemo('ostad1')}>ostad1 — استاد</button>
            <button type="button" onClick={() => fillDemo('daneshjoo1')}>daneshjoo1 — دانشجو</button>
            <button type="button" onClick={() => fillDemo('mehman1')}>mehman1 — دانشجوی مهمان</button>
          </div>
        </div>
      </div>
    </div>
  );
}
