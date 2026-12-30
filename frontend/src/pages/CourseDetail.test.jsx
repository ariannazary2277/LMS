import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CourseDetail from './CourseDetail.jsx';
import { mockAuth, setAuthUser, authUser, paged } from '../test/test-utils.jsx';

const mockGetCourse = vi.fn();
const mockListMaterials = vi.fn();
const mockListExams = vi.fn();
const mockListRequests = vi.fn();
const mockCreateExam = vi.fn();
const mockUpdateExam = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  getCourse: (...a) => mockGetCourse(...a),
  listMaterials: (...a) => mockListMaterials(...a),
  createMaterial: vi.fn(),
  downloadMaterial: vi.fn(),
  listRequests: (...a) => mockListRequests(...a),
  approveRequest: vi.fn(),
  rejectRequest: vi.fn(),
  grantAccess: vi.fn(),
  listExams: (...a) => mockListExams(...a),
  createExam: (...a) => mockCreateExam(...a),
  updateExam: (...a) => mockUpdateExam(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

const COURSE = { id: 1, title: 'شبکه‌های کامپیوتری', description: 'مبانی شبکه', professor: { id: 2, username: 'ostad1' } };

describe('CourseDetail exam form', () => {
  beforeEach(() => {
    setAuthUser(authUser.professor);
    mockGetCourse.mockClear();
    mockListMaterials.mockClear();
    mockListExams.mockClear();
    mockListRequests.mockClear();
    mockCreateExam.mockClear();
    mockUpdateExam.mockClear();
    mockGetCourse.mockResolvedValue(COURSE);
    mockListMaterials.mockResolvedValue(paged([]));
    mockListRequests.mockResolvedValue(paged([]));
    mockCreateExam.mockResolvedValue({ id: 5 });
    mockUpdateExam.mockResolvedValue({ id: 1 });
    mockListExams.mockResolvedValue(paged([
      { id: 1, title: 'آزمون میان‌ترم', is_published: false, time_limit_minutes: 60 },
    ]));
  });

  function renderDetail() {
    return render(
      <MemoryRouter initialEntries={['/courses/1']}>
        <Routes>
          <Route path="/courses/:id" element={<CourseDetail />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('renders the course, its exams and the structured question builder', async () => {
    renderDetail();
    expect(await screen.findByText('شبکه‌های کامپیوتری')).toBeInTheDocument();
    expect(screen.getByText('آزمون میان‌ترم')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ایجاد آزمون' })).toBeInTheDocument();
    expect(screen.getByLabelText('عنوان آزمون')).toBeInTheDocument();
    expect(screen.getByLabelText('پرسش 1')).toBeInTheDocument();
    expect(screen.getByLabelText('گزینه 1')).toBeInTheDocument();
    expect(screen.getByLabelText('گزینه 2')).toBeInTheDocument();
  });

  it('adding a question appends a second question block', async () => {
    renderDetail();
    await screen.findByText('شبکه‌های کامپیوتری');
    fireEvent.click(screen.getByRole('button', { name: 'افزودن پرسش' }));
    expect(screen.getByLabelText('پرسش 2')).toBeInTheDocument();
  });

  it('publish control is a select (not a checkbox) and submitting publishes the exam', async () => {
    renderDetail();
    await screen.findByText('شبکه‌های کامپیوتری');
    // The form has no publish checkbox: publication is a select.
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    const publishSelect = screen.getByLabelText('انتشار فوری');
    expect(publishSelect).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('عنوان آزمون'), { target: { value: 'آزمون نهایی' } });
    fireEvent.change(screen.getByLabelText('پرسش 1'), { target: { value: 'سؤال اول؟' } });
    fireEvent.change(screen.getByLabelText('گزینه 1'), { target: { value: 'الف' } });
    fireEvent.change(screen.getByLabelText('گزینه 2'), { target: { value: 'ب' } });
    fireEvent.change(publishSelect, { target: { value: 'yes' } });
    fireEvent.click(screen.getByRole('button', { name: 'ایجاد آزمون' }));
    await waitFor(() => expect(mockCreateExam).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({
        title: 'آزمون نهایی',
        is_published: true,
        questions: [expect.objectContaining({ text: 'سؤال اول؟', qtype: 'mcq', options: ['الف', 'ب'] })],
      }),
    ));
    expect(await screen.findByText('آزمون ایجاد شد.')).toBeInTheDocument();
  });

  it('shows a validation error when a question has no text', async () => {
    renderDetail();
    await screen.findByText('شبکه‌های کامپیوتری');
    fireEvent.change(screen.getByLabelText('عنوان آزمون'), { target: { value: 'آزمون نهایی' } });
    fireEvent.click(screen.getByRole('button', { name: 'ایجاد آزمون' }));
    expect(await screen.findByText('متن پرسش 1 خالی است.')).toBeInTheDocument();
    expect(mockCreateExam).not.toHaveBeenCalled();
  });

  it('publish toggle calls updateExam with the flipped value', async () => {
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'انتشار' }));
    await waitFor(() => expect(mockUpdateExam).toHaveBeenCalledWith(1, { is_published: true }));
  });
});
