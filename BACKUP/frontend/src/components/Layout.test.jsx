import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { mockAuth, setAuthUser, authUser, paged } from '../test/test-utils.jsx';

const mockListNotifications = vi.fn();
const mockListRegistrations = vi.fn();
const mockListCourses = vi.fn();
const mockListRequests = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  listNotifications: (...a) => mockListNotifications(...a),
  listRegistrations: (...a) => mockListRegistrations(...a),
  listCourses: (...a) => mockListCourses(...a),
  listRequests: (...a) => mockListRequests(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

describe('Layout / sidebar', () => {
  beforeEach(() => {
    mockListNotifications.mockResolvedValue(paged([]));
    mockListRegistrations.mockResolvedValue(paged([]));
    mockListCourses.mockResolvedValue(paged([]));
    mockListRequests.mockResolvedValue(paged([]));
  });

  function sidebar() {
    return document.querySelector('.sidebar-nav');
  }

  function renderLayout(user) {
    setAuthUser(user);
    return render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Layout><div>محتوای تست</div></Layout>} />
          <Route path="/login" element={<div>صفحه ورود تست</div>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('shows the student nav without admin or requests items', async () => {
    renderLayout(authUser.student);
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    const nav = within(sidebar());
    expect(nav.getByText('دوره‌ها')).toBeInTheDocument();
    expect(nav.getByText('کتابخانه')).toBeInTheDocument();
    expect(nav.getByText('آزمون‌ها')).toBeInTheDocument();
    expect(nav.getByText('اعلان‌ها')).toBeInTheDocument();
    expect(nav.getByText('پروفایل')).toBeInTheDocument();
    expect(nav.queryByText('پنل مدیر')).not.toBeInTheDocument();
    expect(nav.queryByText('دسترسی و درخواست‌ها')).not.toBeInTheDocument();
  });

  it('shows پنل مدیر for admins', async () => {
    renderLayout(authUser.admin);
    await waitFor(() => expect(within(sidebar()).getByText('پنل مدیر')).toBeInTheDocument());
    expect(within(sidebar()).queryByText('دسترسی و درخواست‌ها')).not.toBeInTheDocument();
  });

  it('shows دسترسی و درخواست‌ها for professors', async () => {
    renderLayout(authUser.professor);
    await waitFor(() => expect(within(sidebar()).getByText('دسترسی و درخواست‌ها')).toBeInTheDocument());
  });

  it('shows کورس‌های مجاز and hides کتابخانه for guests', async () => {
    renderLayout(authUser.guest);
    await waitFor(() => expect(within(sidebar()).getByText('کورس‌های مجاز')).toBeInTheDocument());
    expect(within(sidebar()).queryByText('کتابخانه')).not.toBeInTheDocument();
  });

  it('shows the user name, role and code in the sidebar', async () => {
    renderLayout(authUser.student);
    // The name/role appear twice (sidebar + mobile header).
    await waitFor(() => expect(screen.getAllByText('دانشجو یک').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/دانشجو · S001/).length).toBeGreaterThan(0);
  });

  it('shows an unread badge when there are unread notifications', async () => {
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, is_read: false }, { id: 2, is_read: false }, { id: 3, is_read: true },
    ]));
    renderLayout(authUser.student);
    // The badge appears in both the sidebar and the mobile tab bar.
    expect((await screen.findAllByText('۲')).length).toBeGreaterThan(0);
  });

  it('logout button calls logout and navigates to login', async () => {
    mockAuth.logout.mockResolvedValue(undefined);
    renderLayout(authUser.student);
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    fireEvent.click(screen.getByText('خروج از حساب'));
    await waitFor(() => expect(mockAuth.logout).toHaveBeenCalled());
    expect(await screen.findByText('صفحه ورود تست')).toBeInTheDocument();
  });
});
