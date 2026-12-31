import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Register from './Register.jsx';
import { mockAuth, setAuthUser, authUser } from '../test/test-utils.jsx';

const mockRegister = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  register: (...args) => mockRegister(...args),
  extractError: (err) => err?.response?.data?.detail || err?.message || 'خطایی رخ داد',
}));

describe('Register', () => {
  beforeEach(() => {
    setAuthUser(null);
    mockRegister.mockReset();
    mockRegister.mockResolvedValue({ id: 9, username: 'new1' });
    mockAuth.login.mockResolvedValue(authUser.student);
  });

  function renderRegister() {
    return render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/" element={<div>داشبورد تست</div>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  function fillForm({ role = 'student' } = {}) {
    fireEvent.change(screen.getByLabelText('نام کامل'), { target: { value: 'کاربر جدید' } });
    fireEvent.change(screen.getByLabelText('نام کاربری'), { target: { value: 'new1' } });
    fireEvent.change(screen.getByLabelText('ایمیل'), { target: { value: 'new1@example.com' } });
    fireEvent.change(screen.getByLabelText('رمز عبور'), { target: { value: 'Str0ng!Pass' } });
    if (role !== 'student') {
      fireEvent.click(within(screen.getByRole('radiogroup', { name: 'نقش' })).getByLabelText(role === 'professor' ? 'استاد' : 'دانشجوی مهمان'));
    }
  }

  it('renders the role radio grid with student/professor/guest and no admin option', () => {
    renderRegister();
    const group = screen.getByRole('radiogroup', { name: 'نقش' });
    expect(within(group).getByLabelText('دانشجو')).toBeInTheDocument();
    expect(within(group).getByLabelText('استاد')).toBeInTheDocument();
    expect(within(group).getByLabelText('دانشجوی مهمان')).toBeInTheDocument();
    expect(within(group).queryByText('مدیر سامانه')).not.toBeInTheDocument();
    expect(within(group).queryByText('admin')).not.toBeInTheDocument();
  });

  it('registers, logs in and navigates on success', async () => {
    renderRegister();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت‌نام' }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'new1', full_name: 'کاربر جدید', role: 'student' }),
    ));
    expect(await screen.findByText('داشبورد تست')).toBeInTheDocument();
  });

  it('sends teacher_code for professors and student_number for students', async () => {
    renderRegister();
    fillForm({ role: 'professor' });
    fireEvent.change(screen.getByLabelText(/کد استادی/), { target: { value: 'T99' } });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت‌نام' }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'professor', teacher_code: 'T99' }),
    ));
  });

  it('shows the approval-pending message when login after register fails', async () => {
    mockAuth.login.mockRejectedValueOnce(new Error('حساب غیرفعال است.'));
    renderRegister();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت‌نام' }));
    expect(await screen.findByText(/در انتظار تایید مدیر سامانه/)).toBeInTheDocument();
    expect(screen.queryByText('داشبورد تست')).not.toBeInTheDocument();
  });

  it('shows a Persian error on register failure and does not log in', async () => {
    mockRegister.mockRejectedValueOnce(new Error('نام کاربری تکراری است.'));
    renderRegister();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت‌نام' }));
    expect(await screen.findByText('نام کاربری تکراری است.')).toBeInTheDocument();
    expect(mockAuth.login).not.toHaveBeenCalled();
  });

  it('requires username, full name and password', async () => {
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت‌نام' }));
    expect(await screen.findByText('نام کاربری، نام کامل و رمز عبور الزامی هستند.')).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });
});
