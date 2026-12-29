import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { requestPasswordReset, confirmPasswordReset, extractError } from '../api.js';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onRequest(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!username.trim()) {
      setError('نام کاربری را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const data = await requestPasswordReset(username.trim());
      setMessage(data.detail || 'کد بازیابی صادر شد.');
      if (data.demo_code) setDemoCode(data.demo_code);
      setStep(2);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onConfirm(e) {
    e.preventDefault();
    setError('');
    if (!code.trim() || !newPassword) {
      setError('کد بازیابی و رمز عبور جدید را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const data = await confirmPasswordReset(username.trim(), code.trim(), newPassword);
      setMessage(data.detail || 'رمز عبور با موفقیت تغییر کرد.');
      navigate('/login');
    } catch (err) {
      setError(extractError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <main className="auth-layout" style={{ gridTemplateColumns: '1fr', maxWidth: '32rem' }}>
      <div className="auth-card">
        <h1>بازیابی رمز عبور</h1>
        {message && <div className="alert success">{message}</div>}
        {error && <div className="alert error">{error}</div>}
        {step === 1 ? (
          <form onSubmit={onRequest}>
            <label>
              نام کاربری
              <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
            </label>
            <button className="btn primary block" type="submit" disabled={busy}>
              {busy ? 'در حال ارسال…' : 'دریافت کد بازیابی'}
            </button>
          </form>
        ) : (
          <>
            {demoCode && (
              <div className="demo-box">
                <strong>کد آزمایشی (دمو):</strong> <code dir="ltr">{demoCode}</code>
                <p className="muted">در محیط واقعی این کد از طریق پیامک یا ایمیل ارسال می‌شود.</p>
              </div>
            )}
            <form onSubmit={onConfirm}>
              <label>
                <span>کد بازیابی</span>
                <input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" />
              </label>
              <label>
                <span>رمز عبور جدید</span>
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
              </label>
              <button className="btn primary block" type="submit" disabled={busy}>
                {busy ? 'در حال بررسی…' : 'تغییر رمز عبور'}
              </button>
            </form>
          </>
        )}
        <div className="auth-links">
          <Link to="/login">بازگشت به ورود</Link>
        </div>
      </div>
      </main>
    </div>
  );
}
