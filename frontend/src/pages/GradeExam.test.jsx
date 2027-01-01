import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import GradeExam from './GradeExam.jsx';
import { mockAuth, setAuthUser, authUser, paged } from '../test/test-utils.jsx';

const mockListAttempts = vi.fn();
const mockGradeAttempt = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  listAttempts: (...a) => mockListAttempts(...a),
  gradeAttempt: (...a) => mockGradeAttempt(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

const ATTEMPTS = paged([
  {
    id: 10,
    student: { id: 3, username: 'daneshjoo1', full_name: 'دانشجو یک' },
    status: 'waiting_grading',
    total_score: null,
    answers: [
      { id: 21, question: { id: 11, text: 'تفاوت TCP و UDP؟', qtype: 'descriptive', points: 4 }, text: 'TCP اتصال‌گرا است.', score: null },
    ],
  },
]);

describe('GradeExam', () => {
  beforeEach(() => {
    setAuthUser(authUser.professor);
    mockListAttempts.mockClear();
    mockGradeAttempt.mockClear();
    mockListAttempts.mockResolvedValue(ATTEMPTS);
    mockGradeAttempt.mockResolvedValue({ id: 10, total_score: 3 });
  });

  function renderGrade() {
    return render(
      <MemoryRouter initialEntries={['/exams/1/grade']}>
        <Routes>
          <Route path="/exams/:id/grade" element={<GradeExam />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('lists attempts with student name and score', async () => {
    renderGrade();
    expect(await screen.findByText('دانشجو یک')).toBeInTheDocument();
    // The API returns the status code; the table shows its Persian label.
    expect(screen.getByText('در انتظار تصحیح')).toBeInTheDocument();
    expect(screen.queryByText('waiting_grading')).not.toBeInTheDocument();
  });

  it('shows Persian labels for every attempt status', async () => {
    mockListAttempts.mockResolvedValue(paged([
      { id: 11, student: { full_name: 'الف' }, status: 'in_progress', total_score: null, answers: [] },
      { id: 12, student: { full_name: 'ب' }, status: 'submitted', total_score: null, answers: [] },
      { id: 13, student: { full_name: 'ج' }, status: 'graded', total_score: 5, answers: [] },
    ]));
    renderGrade();
    expect(await screen.findByText('در حال برگزاری')).toBeInTheDocument();
    expect(screen.getByText('ارسال‌شده')).toBeInTheDocument();
    expect(screen.getByText('تصحیح‌شده')).toBeInTheDocument();
    expect(screen.queryByText('in_progress')).not.toBeInTheDocument();
    expect(screen.queryByText('submitted')).not.toBeInTheDocument();
    expect(screen.queryByText('graded')).not.toBeInTheDocument();
  });

  it('opens an attempt, shows the descriptive answer and grades it', async () => {
    renderGrade();
    await screen.findByText('دانشجو یک');
    fireEvent.click(screen.getByRole('button', { name: 'مشاهده پاسخ‌ها' }));
    expect(await screen.findByText('تفاوت TCP و UDP؟')).toBeInTheDocument();
    expect(screen.getByText('TCP اتصال‌گرا است.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('نمره (پاسخ تشریحی)'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نمره‌دهی' }));
    await waitFor(() => expect(mockGradeAttempt).toHaveBeenCalledWith(
      10, { answers: [{ answer_id: 21, score: 3 }] },
    ));
    expect(await screen.findByText('نمره‌دهی ثبت شد.')).toBeInTheDocument();
  });

  it('shows an error when no score was entered', async () => {
    renderGrade();
    await screen.findByText('دانشجو یک');
    fireEvent.click(screen.getByRole('button', { name: 'مشاهده پاسخ‌ها' }));
    await screen.findByText('تفاوت TCP و UDP؟');
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نمره‌دهی' }));
    expect(await screen.findByText('نمره‌ای وارد نشده است.')).toBeInTheDocument();
    expect(mockGradeAttempt).not.toHaveBeenCalled();
  });

  it('shows an empty state when there are no attempts', async () => {
    mockListAttempts.mockResolvedValue(paged([]));
    renderGrade();
    expect(await screen.findByText('هنوز تلاشی برای این آزمون ثبت نشده است.')).toBeInTheDocument();
  });
});
