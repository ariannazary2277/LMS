import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { extractError } from '../api.js';
import AuthShell from '../components/AuthShell.jsx';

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

  return (
    <AuthShell tab="login">
      <h1>ورود به سامانه</h1>
      <p className="muted">برای ورود، نام کاربری و رمز عبور خود را وارد کنید.</p>
      {error && <div className="alert error">{error}</div>}
      <form onSubmit={onSubmit}>
        <label>
          <span>نام کاربری</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            dir="ltr"
          />
        </label>
        <label>
          <span>رمز عبور</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            dir="ltr"
          />
        </label>
        <button className="btn primary block" type="submit" disabled={busy}>
          {busy ? 'در حال ورود…' : 'ورود به سامانه'}
        </button>
      </form>
      <div className="auth-links">
        <Link to="/forgot">فراموشی رمز عبور</Link>
      </div>
    </AuthShell>
  );
}
