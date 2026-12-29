import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register as apiRegister, extractError } from '../api.js';
import { useAuth } from '../auth.jsx';

export default function Register() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [form, setForm] = useState({
    username: '',
    password: '',
    full_name: '',
    email: '',
    role: 'student',
  });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!form.username.trim() || !form.password || !form.full_name.trim()) {
      setError('نام کاربری، نام کامل و رمز عبور الزامی هستند.');
      return;
    }
    setBusy(true);
    try {
      await apiRegister(form);
    } catch (err) {
      setError(extractError(err));
      setBusy(false);
      return;
    }
    try {
      await login(form.username.trim(), form.password);
      navigate('/', { replace: true });
    } catch {
      // Registration succeeded but the account is waiting for admin
      // approval (ADMIN_APPROVAL_REQUIRED): logging in is not possible yet.
      setMessage('ثبت‌نام انجام شد؛ حساب شما در انتظار تایید مدیر سامانه است. پس از تایید می‌توانید وارد شوید.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>ثبت‌نام در سامانه</h1>
        <p className="muted">ثبت‌نام در سامانه آزاد است؛ پس از ثبت‌نام وارد داشبورد می‌شوید.</p>
        {error && <div className="alert error">{error}</div>}
        {message && <div className="alert success">{message}</div>}
        <form onSubmit={onSubmit}>
          <label>
            نام کاربری
            <input value={form.username} onChange={(e) => set('username', e.target.value)} autoComplete="username" />
          </label>
          <label>
            نام کامل
            <input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} />
          </label>
          <label>
            ایمیل
            <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" dir="ltr" />
          </label>
          <label>
            رمز عبور
            <input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
          </label>
          <label>
            نقش
            <select value={form.role} onChange={(e) => set('role', e.target.value)}>
              <option value="student">دانشجو</option>
              <option value="professor">استاد</option>
              <option value="guest">دانشجوی مهمان</option>
            </select>
          </label>
          <button className="btn primary block" type="submit" disabled={busy}>
            {busy ? 'در حال ثبت‌نام…' : 'ثبت‌نام'}
          </button>
        </form>
        <div className="auth-links">
          <Link to="/login">حساب دارید؟ وارد شوید</Link>
        </div>
      </div>
    </div>
  );
}
