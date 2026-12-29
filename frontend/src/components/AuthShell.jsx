import { Link } from 'react-router-dom';

const FEATURES = [
  'دسترسی به کورس‌ها و محتوای آموزشی',
  'کتابخانه مجازی با جست‌وجو و دانلود منابع',
  'آزمون‌های آنلاین با زمان‌بندی مشخص',
  'اعلان‌ها برای محتوای جدید و آزمون‌ها',
  'نظارت مدیر سامانه بر کاربران و منابع',
];

function CheckIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <path d="M22 4L12 14.01l-3-3" />
    </svg>
  );
}

function GraduationCap() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 10L12 5 2 10l10 5 10-5z" />
      <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5" />
      <path d="M22 10v6" />
    </svg>
  );
}

export default function AuthShell({ tab, children }) {
  return (
    <div className="auth-page">
      <main className="auth-layout">
        <section className="auth-hero">
          <div className="auth-mark" aria-hidden="true"><GraduationCap /></div>
          <h1>سامانه آموزش و کتابخانه مجازی دانشگاه</h1>
          <p>
            سامانه مدیریت آموزش، کورس‌ها و آزمون‌ها؛ با کتابخانه مجازی برای
            دسترسی دانشجویان و اساتید به منابع آموزشی.
          </p>
          <div className="auth-features">
            {FEATURES.map((f) => (
              <div className="auth-feature" key={f}><CheckIcon /><span>{f}</span></div>
            ))}
          </div>
        </section>
        <section className="auth-card">
          <div className="auth-tabs" role="tablist">
            <Link to="/login" className={`auth-tab ${tab === 'login' ? 'active' : ''}`}>ورود</Link>
            <Link to="/register" className={`auth-tab ${tab === 'register' ? 'active' : ''}`}>ثبت‌نام</Link>
          </div>
          {children}
        </section>
      </main>
    </div>
  );
}
