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
  const [busy, setBusy] = useState(false);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.username.trim() || !form.password || !form.full_name.trim()) {
      setError('نام کاربری، نام کامل و رمز عبور الزامی هستند.');
      return;
    }
    setBusy(true);
    try {
      await apiRegister(form);
      await login(form.username.trim(), form.password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(extractError(err));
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
        <form onSubmit={onSubmit}>
          <label>
            نام کاربری
            <input value={form.username} onChange={(e) => set(e.target.value, 'username')} autoComplete="username" />
          </label>
          <label>
            نام کامل
            <input value={form.full_name} onChange={(e) => set(e.target.value, 'full_name')} />
          </label>
          <label>
            ایمیل
            <input type="email" value={form.email} onChange={(e) => set(e.target.value, 'email')} autoComplete="email" dir="ltr" />
          </label>
          <label>
            رمز عبور
            <input type="password" value={form.password} onChange={(e) => set(e.target.value, 'password')} autoComplete="new-password" />
          </label>
          <label>
            نقش
            <select value={form.role} onChange={(e) => set(e.target.value, 'role')}>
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
