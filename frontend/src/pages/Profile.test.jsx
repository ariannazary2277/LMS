import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Profile from './Profile.jsx';
import { mockAuth, setAuthUser, authUser } from '../test/test-utils.jsx';

const mockUpdateProfile = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  updateProfile: (...a) => mockUpdateProfile(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

function renderProfile(user) {
  setAuthUser(user);
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
        <Route path="/login" element={<div>صفحه ورود تست</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Profile', () => {
  it('shows the Persian role label, not the English role code', () => {
    renderProfile(authUser.professor);
    expect(screen.getByText('استاد')).toBeInTheDocument();
    expect(screen.queryByText('professor')).not.toBeInTheDocument();
  });

  it('shows the Persian role label for students and guests', () => {
    renderProfile(authUser.guest);
    expect(screen.getByText('دانشجوی مهمان')).toBeInTheDocument();
    expect(screen.queryByText('guest')).not.toBeInTheDocument();
  });

  it('has a red logout button at the end that logs out and goes to login', async () => {
    mockAuth.logout.mockResolvedValue(undefined);
    renderProfile(authUser.student);
    const button = screen.getByRole('button', { name: 'خروج از حساب' });
    expect(button.className).toContain('danger');
    fireEvent.click(button);
    await waitFor(() => expect(mockAuth.logout).toHaveBeenCalled());
    expect(await screen.findByText('صفحه ورود تست')).toBeInTheDocument();
  });
});
