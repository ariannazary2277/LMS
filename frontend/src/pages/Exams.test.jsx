import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Exams from './Exams.jsx';
import { mockAuth, setAuthUser, authUser, paged } from '../test/test-utils.jsx';

const mockListCourses = vi.fn();
const mockListExams = vi.fn();
const mockExamResult = vi.fn();
const mockUpdateExam = vi.fn();
const mockDeleteExam = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  listCourses: (...a) => mockListCourses(...a),
  listExams: (...a) => mockListExams(...a),
  examResult: (...a) => mockExamResult(...a),
  updateExam: (...a) => mockUpdateExam(...a),
  deleteExam: (...a) => mockDeleteExam(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

const COURSE = { id: 1, title: 'شبکه‌های کامپیوتری', professor: { id: 2, username: 'ostad1' } };
const EXAM = { id: 5, title: 'آزمون میان‌ترم', description: '', is_published: true, time_limit_minutes: 60 };

describe('Exams list', () => {
  beforeEach(() => {
    setAuthUser(authUser.student);
    mockListCourses.mockClear();
    mockListExams.mockClear();
    mockExamResult.mockClear();
    mockUpdateExam.mockClear();
    mockDeleteExam.mockClear();
    mockDeleteExam.mockResolvedValue({});
    mockUpdateExam.mockResolvedValue({ id: 5 });
    mockListCourses.mockResolvedValue(paged([COURSE]));
    mockListExams.mockResolvedValue(paged([EXAM]));
    mockExamResult.mockRejectedValue(new Error('no attempt'));
  });

  function renderExams() {
    return render(
      <MemoryRouter>
        <Exams />
      </MemoryRouter>,
    );
  }

  it('student who has not attempted sees شرکت در آزمون', async () => {
    renderExams();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    expect(screen.getByText('شرکت در آزمون')).toBeInTheDocument();
    expect(screen.queryByText('مشاهده نتیجه')).not.toBeInTheDocument();
  });

  it('student who already attempted sees مشاهده نتیجه instead', async () => {
    mockExamResult.mockResolvedValue({ total_score: 2, status: 'graded' });
    renderExams();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    expect(screen.getByText('مشاهده نتیجه')).toBeInTheDocument();
    expect(screen.queryByText('شرکت در آزمون')).not.toBeInTheDocument();
  });

  it('professor sees no take link, only تصحیح and manage buttons', async () => {
    setAuthUser(authUser.professor);
    renderExams();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    expect(screen.queryByText('شرکت در آزمون')).not.toBeInTheDocument();
    expect(screen.queryByText('مشاهده نتیجه')).not.toBeInTheDocument();
    expect(screen.getByText('تصحیح')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'لغو انتشار' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument();
  });

  it('admin sees delete and publish controls, no take link', async () => {
    setAuthUser(authUser.admin);
    renderExams();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    expect(screen.queryByText('شرکت در آزمون')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'لغو انتشار' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument();
  });

  it('deleting an exam calls deleteExam and removes it', async () => {
    setAuthUser(authUser.professor);
    vi.stubGlobal('confirm', () => true);
    renderExams();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    await waitFor(() => expect(mockDeleteExam).toHaveBeenCalledWith(5));
    expect(await screen.findByText('آزمون حذف شد.')).toBeInTheDocument();
    expect(screen.queryByText('آزمون میان‌ترم')).not.toBeInTheDocument();
  });

  it('publish toggle calls updateExam with the flipped value', async () => {
    setAuthUser(authUser.professor);
    renderExams();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'لغو انتشار' }));
    await waitFor(() => expect(mockUpdateExam).toHaveBeenCalledWith(5, { is_published: false }));
  });
});
