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

  it('shows دوره‌های مجاز and hides کتابخانه for guests', async () => {
    renderLayout(authUser.guest);
    await waitFor(() => expect(within(sidebar()).getByText('دوره‌های مجاز')).toBeInTheDocument());
    expect(within(sidebar()).queryByText('کتابخانه')).not.toBeInTheDocument();
  });

  it('shows the user name, role and code in the sidebar', async () => {
    renderLayout(authUser.student);
    // The name/role appear twice (sidebar + mobile header).
    await waitFor(() => expect(screen.getAllByText('دانشجو یک').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/دانشجو · S001/).length).toBeGreaterThan(0);
  });

  it('shows a yellow numberless dot when there are unread notifications', async () => {
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, is_read: false }, { id: 2, is_read: false }, { id: 3, is_read: true },
    ]));
    renderLayout(authUser.student);
    // One dot in the sidebar and one in the mobile tab bar; no number anywhere.
    expect((await screen.findAllByLabelText('مورد جدید'))).toHaveLength(2);
    expect(screen.queryByText('۲')).not.toBeInTheDocument();
  });

  it('logout button calls logout and navigates to login', async () => {
    mockAuth.logout.mockResolvedValue(undefined);
    renderLayout(authUser.student);
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    fireEvent.click(screen.getByText('خروج از حساب'));
    await waitFor(() => expect(mockAuth.logout).toHaveBeenCalled());
    expect(await screen.findByText('صفحه ورود تست')).toBeInTheDocument();
  });

  it('clears the unread dot when a notification is marked read elsewhere', async () => {
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, is_read: false }, { id: 2, is_read: false }, { id: 3, is_read: true },
    ]));
    renderLayout(authUser.student);
    // The dot appears in both the sidebar and the mobile tab bar.
    expect((await screen.findAllByLabelText('مورد جدید'))).toHaveLength(2);
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, is_read: true }, { id: 2, is_read: true }, { id: 3, is_read: true },
    ]));
    fireEvent(window, new CustomEvent('lms:notifications-read'));
    await waitFor(() => expect(screen.queryAllByLabelText('مورد جدید')).toHaveLength(0));
  });

  it('shows a dot on the requests tab while a membership request is pending, and clears it when none remain', async () => {
    mockListCourses.mockResolvedValue(paged([
      { id: 7, title: 'دوره تست', professor: { id: 2, username: 'ostad1' } },
    ]));
    mockListRequests.mockResolvedValue(paged([{ id: 1, status: 'pending' }]));
    setAuthUser(authUser.professor);
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Layout><div>محتوای تست</div></Layout>} />
          <Route path="/courses" element={<Layout><div>صفحه دوره‌ها</div></Layout>} />
        </Routes>
      </MemoryRouter>,
    );
    expect((await screen.findAllByLabelText('مورد جدید'))).toHaveLength(2);
    mockListRequests.mockResolvedValue(paged([{ id: 1, status: 'approved' }]));
    fireEvent.click(within(sidebar()).getByText('دوره‌ها'));
    await waitFor(() => expect(screen.queryAllByLabelText('مورد جدید')).toHaveLength(0));
  });

  it('shows a dot on the admin tab while a registration is pending, and clears it when none remain', async () => {
    mockListRegistrations.mockResolvedValue(paged([{ id: 1, username: 'newuser' }]));
    setAuthUser(authUser.admin);
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Layout><div>محتوای تست</div></Layout>} />
          <Route path="/courses" element={<Layout><div>صفحه دوره‌ها</div></Layout>} />
        </Routes>
      </MemoryRouter>,
    );
    expect((await screen.findAllByLabelText('مورد جدید'))).toHaveLength(2);
    mockListRegistrations.mockResolvedValue(paged([]));
    fireEvent.click(within(sidebar()).getByText('دوره‌ها'));
    await waitFor(() => expect(screen.queryAllByLabelText('مورد جدید')).toHaveLength(0));
  });

  it('reloads badges when the route changes', async () => {
    setAuthUser(authUser.student);
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Layout><div>محتوای تست</div></Layout>} />
          <Route path="/courses" element={<Layout><div>صفحه دوره‌ها</div></Layout>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    const calls = mockListNotifications.mock.calls.length;
    fireEvent.click(within(sidebar()).getByText('دوره‌ها'));
    await waitFor(() => expect(mockListNotifications.mock.calls.length).toBeGreaterThan(calls));
    expect(await screen.findByText('صفحه دوره‌ها')).toBeInTheDocument();
  });

  it('mobile header shows a back button instead of logout', async () => {
    renderLayout(authUser.student);
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    const header = document.querySelector('.mobile-header');
    expect(within(header).getByRole('button', { name: /بازگشت/ })).toBeInTheDocument();
    expect(within(header).queryByText('خروج')).not.toBeInTheDocument();
    // The desktop sidebar logout stays where it was.
    expect(screen.getByText('خروج از حساب')).toBeInTheDocument();
  });

  it('back button goes to the previous page when there is history', async () => {
    const origLength = Object.getOwnPropertyDescriptor(window.history, 'length');
    setAuthUser(authUser.student);
    render(
      <MemoryRouter initialEntries={['/profile', '/']} initialIndex={1}>
        <Routes>
          <Route path="/" element={<Layout><div>محتوای تست</div></Layout>} />
          <Route path="/profile" element={<div>صفحه پروفایل تست</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    Object.defineProperty(window.history, 'length', { value: 2, configurable: true });
    try {
      fireEvent.click(screen.getByRole('button', { name: /بازگشت/ }));
      expect(await screen.findByText('صفحه پروفایل تست')).toBeInTheDocument();
    } finally {
      if (origLength) Object.defineProperty(window.history, 'length', origLength);
    }
  });

  it('back button falls back to home when there is no history', async () => {
    renderLayout(authUser.student);
    await waitFor(() => expect(within(sidebar()).getByText('داشبورد')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /بازگشت/ }));
    expect(screen.getByText('محتوای تست')).toBeInTheDocument();
  });
});
