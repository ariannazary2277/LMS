import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Dashboard from './Dashboard.jsx';
import { mockAuth, setAuthUser, authUser, paged, renderWithRouter } from '../test/test-utils.jsx';

const mockListCourses = vi.fn();
const mockListNotifications = vi.fn();
const mockListResources = vi.fn();
const mockListExams = vi.fn();
const mockListRequests = vi.fn();
const mockListRegistrations = vi.fn();
const mockMarkNotificationRead = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  listCourses: (...a) => mockListCourses(...a),
  listNotifications: (...a) => mockListNotifications(...a),
  listResources: (...a) => mockListResources(...a),
  listExams: (...a) => mockListExams(...a),
  listRequests: (...a) => mockListRequests(...a),
  listRegistrations: (...a) => mockListRegistrations(...a),
  markNotificationRead: (...a) => mockMarkNotificationRead(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

function course(id) {
  return { id, title: `دوره ${id}`, description: 'توضیح', professor: { id: 2, username: 'ostad1', full_name: 'استاد یک' }, is_active: true };
}
function resource(id) {
  return { id, title: `منبع ${id}`, author: 'نویسنده', category: 'book', description: 'توضیح' };
}

describe('Dashboard', () => {
  beforeEach(() => {
    mockListCourses.mockResolvedValue(paged([1, 2, 3, 4, 5].map(course)));
    mockListResources.mockResolvedValue(paged([1, 2, 3, 4, 5].map(resource)));
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, title: 'اعلان ۱', message: 'متن ۱', is_read: false, created_at: '2026-01-01T00:00:00Z' },
      { id: 2, title: 'اعلان ۲', message: 'متن ۲', is_read: false, created_at: '2026-01-01T00:00:00Z' },
      { id: 3, title: 'اعلان ۳', message: 'متن ۳', is_read: true, created_at: '2026-01-01T00:00:00Z' },
      { id: 4, title: 'اعلان ۴', message: 'متن ۴', is_read: true, created_at: '2026-01-01T00:00:00Z' },
    ]));
    mockListExams.mockResolvedValue(paged([{ id: 1 }]));
    mockListRequests.mockResolvedValue(paged([]));
    mockListRegistrations.mockResolvedValue(paged([]));
    mockMarkNotificationRead.mockResolvedValue({ id: 1, is_read: true });
  });

  it('clicking a notification preview marks it read and navigates to its link', async () => {
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, title: 'محتوای جدید در دوره', message: 'متن ۱', is_read: false, link: '/courses/3', created_at: '2026-01-01T00:00:00Z' },
    ]));
    setAuthUser(authUser.student);
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/courses/:id" element={<div>صفحه دوره تست</div>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText('محتوای جدید در دوره');
    fireEvent.click(screen.getByText('محتوای جدید در دوره'));
    await waitFor(() => expect(mockMarkNotificationRead).toHaveBeenCalledWith(1));
    expect(await screen.findByText('صفحه دوره تست')).toBeInTheDocument();
  });

  it('greets the student and shows Persian-digit stat cards', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Dashboard />);
    expect(await screen.findByText('سلام، دانشجو یک')).toBeInTheDocument();
    expect(screen.getByText('داشبورد دانشجو', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('دوره‌های مجاز من')).toBeInTheDocument();
    expect(screen.getByText('منابع کتابخانه')).toBeInTheDocument();
    expect(screen.getByText('اعلان‌های خوانده‌نشده')).toBeInTheDocument();
    expect(screen.getByText('آزمون‌های پیش رو')).toBeInTheDocument();
    // 5 courses, 5 resources, 2 unread, 5 exams — all rendered in fa-IR digits.
    expect(screen.getAllByText('۵').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('۲')).toBeInTheDocument();
  });

  it('shows at most 4 courses and 4 library resources', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Dashboard />);
    await screen.findByText('دوره 1');
    expect(screen.getByText('دوره 4')).toBeInTheDocument();
    expect(screen.queryByText('دوره 5')).not.toBeInTheDocument();
    expect(screen.getByText('منبع 4')).toBeInTheDocument();
    expect(screen.queryByText('منبع 5')).not.toBeInTheDocument();
  });

  it('shows at most 3 notifications', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Dashboard />);
    await screen.findByText('اعلان ۱');
    expect(screen.getByText('اعلان ۳')).toBeInTheDocument();
    expect(screen.queryByText('اعلان ۴')).not.toBeInTheDocument();
  });

  it('shows the pending-requests stat for professors', async () => {
    mockListRequests.mockResolvedValue(paged([{ id: 1, status: 'pending' }, { id: 2, status: 'pending' }]));
    setAuthUser(authUser.professor);
    renderWithRouter(<Dashboard />);
    expect(await screen.findByText('درخواست عضویت در انتظار')).toBeInTheDocument();
    expect(await screen.findByText('کار در انتظار شما')).toBeInTheDocument();
  });

  it('hides the library section for guests', async () => {
    setAuthUser(authUser.guest);
    renderWithRouter(<Dashboard />);
    await screen.findByText('سلام، مهمان یک');
    expect(screen.queryByText('تازه‌های کتابخانه')).not.toBeInTheDocument();
    expect(screen.queryByText('منابع کتابخانه')).not.toBeInTheDocument();
  });

  it('shows empty states when there is nothing to show', async () => {
    mockListCourses.mockResolvedValue(paged([]));
    mockListResources.mockResolvedValue(paged([]));
    mockListNotifications.mockResolvedValue(paged([]));
    mockListExams.mockResolvedValue(paged([]));
    setAuthUser(authUser.student);
    renderWithRouter(<Dashboard />);
    await waitFor(() => expect(screen.getByText('اعلانی ندارید.')).toBeInTheDocument());
    expect(screen.getByText(/هنوز به هیچ دوره‌ای دسترسی ندارید/)).toBeInTheDocument();
    expect(screen.getByText('هنوز منبعی در کتابخانه ثبت نشده است.')).toBeInTheDocument();
  });
});
