import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Login from './Login.jsx';
import { mockAuth, setAuthUser, authUser } from '../test/test-utils.jsx';

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  extractError: (err) => err?.response?.data?.detail || err?.message || 'خطایی رخ داد',
}));

describe('Login', () => {
  beforeEach(() => {
    setAuthUser(null);
    mockAuth.login.mockResolvedValue(authUser.student);
  });

  function renderLogin() {
    return render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<div>داشبورد تست</div>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('renders username/password fields and a full-width submit button', () => {
    renderLogin();
    expect(screen.getByLabelText('نام کاربری')).toBeInTheDocument();
    expect(screen.getByLabelText('رمز عبور')).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: 'ورود به سامانه' });
    expect(btn).toBeInTheDocument();
    expect(btn.className).toContain('block');
  });

  it('shows a Persian error when fields are empty', async () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'ورود به سامانه' }));
    expect(await screen.findByText('نام کاربری و رمز عبور را وارد کنید.')).toBeInTheDocument();
    expect(mockAuth.login).not.toHaveBeenCalled();
  });

  it('calls login with the entered credentials and navigates on success', async () => {
    renderLogin();
    fireEvent.change(screen.getByLabelText('نام کاربری'), { target: { value: 'daneshjoo1' } });
    fireEvent.change(screen.getByLabelText('رمز عبور'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به سامانه' }));
    await waitFor(() => expect(mockAuth.login).toHaveBeenCalledWith('daneshjoo1', '123456'));
    expect(await screen.findByText('داشبورد تست')).toBeInTheDocument();
  });

  it('shows a Persian error on failed login and stays on the page', async () => {
    mockAuth.login.mockRejectedValueOnce(new Error('نام کاربری یا رمز عبور اشتباه است.'));
    renderLogin();
    fireEvent.change(screen.getByLabelText('نام کاربری'), { target: { value: 'daneshjoo1' } });
    fireEvent.change(screen.getByLabelText('رمز عبور'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به سامانه' }));
    expect(await screen.findByText('نام کاربری یا رمز عبور اشتباه است.')).toBeInTheDocument();
    expect(screen.queryByText('داشبورد تست')).not.toBeInTheDocument();
  });

  it('does not render any demo-accounts box', () => {
    renderLogin();
    expect(screen.queryByText(/حساب‌های آزمایشی/)).not.toBeInTheDocument();
    expect(screen.queryByText(/123456/)).not.toBeInTheDocument();
    expect(screen.queryByText('admin')).not.toBeInTheDocument();
    expect(screen.queryByText('ostad1')).not.toBeInTheDocument();
  });
});
