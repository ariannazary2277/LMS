import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Courses from './Courses.jsx';
import { mockAuth, setAuthUser, authUser, paged, renderWithRouter } from '../test/test-utils.jsx';

const mockListCourses = vi.fn();
const mockListDiscoverable = vi.fn();
const mockCreateCourse = vi.fn();
const mockRequestAccess = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  listCourses: (...a) => mockListCourses(...a),
  listDiscoverableCourses: (...a) => mockListDiscoverable(...a),
  createCourse: (...a) => mockCreateCourse(...a),
  requestAccess: (...a) => mockRequestAccess(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

function course(id, title) {
  return { id, title, description: 'توضیح', professor: { username: 'ostad1', full_name: 'استاد یک' }, is_active: true };
}

describe('Courses', () => {
  beforeEach(() => {
    mockListCourses.mockResolvedValue(paged([course(1, 'شبکه‌های کامپیوتری')]));
    mockListDiscoverable.mockResolvedValue(paged([course(2, 'مهندسی نرم‌افزار'), course(3, 'پایگاه داده')]));
    mockCreateCourse.mockResolvedValue({ id: 9 });
    mockRequestAccess.mockResolvedValue({ id: 5, status: 'pending' });
  });

  it('shows the discoverable section for students', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Courses />);
    expect(await screen.findByText('کورس‌های دیگر — درخواست دسترسی')).toBeInTheDocument();
    expect(screen.getByText('مهندسی نرم‌افزار')).toBeInTheDocument();
    expect(screen.getByText('پایگاه داده')).toBeInTheDocument();
    expect(screen.getByText('شبکه‌های کامپیوتری')).toBeInTheDocument();
  });

  it('request button calls requestAccess and shows the success message', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Courses />);
    await screen.findByText('مهندسی نرم‌افزار');
    const buttons = screen.getAllByRole('button', { name: 'درخواست دسترسی' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(mockRequestAccess).toHaveBeenCalledWith(2));
    expect(await screen.findByText('درخواست دسترسی ثبت شد و در انتظار تایید استاد است.')).toBeInTheDocument();
  });

  it('hides the discoverable section and shows the create form for professors', async () => {
    setAuthUser(authUser.professor);
    renderWithRouter(<Courses />);
    await screen.findByText('شبکه‌های کامپیوتری');
    expect(screen.queryByText('کورس‌های دیگر — درخواست دسترسی')).not.toBeInTheDocument();
    expect(screen.getByText('ایجاد کورس جدید')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'درخواست دسترسی' })).not.toBeInTheDocument();
  });

  it('hides the discoverable section for admins (they already see all courses)', async () => {
    setAuthUser(authUser.admin);
    mockListDiscoverable.mockClear();
    renderWithRouter(<Courses />);
    await screen.findByText('شبکه‌های کامپیوتری');
    expect(screen.queryByText('کورس‌های دیگر — درخواست دسترسی')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'درخواست دسترسی' })).not.toBeInTheDocument();
    expect(mockListDiscoverable).not.toHaveBeenCalled();
  });

  it('professor can create a course', async () => {
    setAuthUser(authUser.professor);
    renderWithRouter(<Courses />);
    await screen.findByText('شبکه‌های کامپیوتری');
    fireEvent.change(screen.getByLabelText('عنوان کورس'), { target: { value: 'هوش مصنوعی' } });
    fireEvent.click(screen.getByRole('button', { name: 'ایجاد کورس' }));
    await waitFor(() => expect(mockCreateCourse).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'هوش مصنوعی' }),
    ));
    expect(await screen.findByText('کورس با موفقیت ایجاد شد.')).toBeInTheDocument();
  });

  it('search filters both lists', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Courses />);
    await screen.findByText('مهندسی نرم‌افزار');
    fireEvent.change(screen.getByPlaceholderText('جست‌وجوی کورس…'), { target: { value: 'پایگاه' } });
    expect(screen.queryByText('مهندسی نرم‌افزار')).not.toBeInTheDocument();
    expect(screen.getByText('پایگاه داده')).toBeInTheDocument();
  });
});
