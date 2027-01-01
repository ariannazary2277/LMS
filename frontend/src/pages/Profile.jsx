import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { updateProfile, extractError } from '../api.js';

const ROLE_LABEL = { professor: 'استاد', student: 'دانشجو', guest: 'دانشجوی مهمان', admin: 'مدیر سامانه' };

export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [studentNumber, setStudentNumber] = useState(user?.student_number || '');
  const [teacherCode, setTeacherCode] = useState(user?.teacher_code || '');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const updated = await updateProfile({
        full_name: fullName,
        email,
        student_number: studentNumber,
        teacher_code: teacherCode,
      });
      setUser(updated);
      setMessage('پروفایل با موفقیت به‌روز شد.');
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function onLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div>
      <div className="page-head"><h1 className="page-title">پروفایل من</h1></div>
      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}
      <section className="form-card">
        <p>نام کاربری: <strong>{user?.username}</strong></p>
        <p>نقش: <strong>{ROLE_LABEL[user?.role] || user?.role}</strong></p>
        <form onSubmit={onSubmit}>
          <div className="form-grid">
          <label>
            نام کامل
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </label>
          <label>
            ایمیل
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" />
          </label>
          <label>
            شماره دانشجویی
            <input value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} dir="ltr" />
          </label>
          <label>
            کد استادی
            <input value={teacherCode} onChange={(e) => setTeacherCode(e.target.value)} dir="ltr" />
          </label>
          </div>
          <button className="btn primary" type="submit">ذخیره تغییرات</button>
        </form>
      </section>
      <div style={{ marginTop: '1.5rem' }}>
        <button className="btn danger" type="button" onClick={onLogout}>خروج از حساب</button>
      </div>
    </div>
  );
}
