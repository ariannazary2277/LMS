import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register as apiRegister, extractError } from '../api.js';
import { useAuth } from '../auth.jsx';
import AuthShell from '../components/AuthShell.jsx';

const ROLES = [
  { value: 'student', label: 'دانشجو' },
  { value: 'professor', label: 'استاد' },
  { value: 'guest', label: 'دانشجوی مهمان' },
];

export default function Register() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [form, setForm] = useState({
    username: '',
    password: '',
    full_name: '',
    email: '',
    role: 'student',
    code: '',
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
    const payload = {
      username: form.username.trim(),
      password: form.password,
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      role: form.role,
    };
    if (form.code.trim()) {
      if (form.role === 'professor') payload.teacher_code = form.code.trim();
      else payload.student_number = form.code.trim();
    }
    try {
      await apiRegister(payload);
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
    <AuthShell tab="register">
      <h1>ثبت‌نام در سامانه</h1>
      <p className="muted">ثبت‌نام در سامانه آزاد است؛ پس از ثبت‌نام وارد داشبورد می‌شوید.</p>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <label>
            <span>نام کامل</span>
            <input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} />
          </label>
          <label>
            <span>نام کاربری</span>
            <input value={form.username} onChange={(e) => set('username', e.target.value)} autoComplete="username" dir="ltr" />
          </label>
          <label>
            <span>ایمیل</span>
            <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" dir="ltr" />
          </label>
          <label>
            <span>کد {form.role === 'professor' ? 'استادی' : 'دانشجویی'} (اختیاری)</span>
            <input value={form.code} onChange={(e) => set('code', e.target.value)} dir="ltr" />
          </label>
        </div>
        <label>
          <span>رمز عبور</span>
          <input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" dir="ltr" />
        </label>
        <span className="field-label">نقش</span>
        <div className="role-grid" role="radiogroup" aria-label="نقش">
          {ROLES.map((r) => (
            <label key={r.value} className={`role-option ${form.role === r.value ? 'selected' : ''}`}>
              <input
                type="radio"
                name="role"
                value={r.value}
                checked={form.role === r.value}
                onChange={() => set('role', r.value)}
              />
              {r.label}
            </label>
          ))}
        </div>
        <button className="btn primary block" type="submit" disabled={busy}>
          {busy ? 'در حال ثبت‌نام…' : 'ثبت‌نام'}
        </button>
      </form>
      <div className="auth-links">
        <Link to="/login">حساب دارید؟ وارد شوید</Link>
      </div>
    </AuthShell>
  );
}
