import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import TakeExam from './TakeExam.jsx';
import { mockAuth, setAuthUser, authUser } from '../test/test-utils.jsx';

const mockGetExam = vi.fn();
const mockStartExam = vi.fn();
const mockAnswerQuestion = vi.fn();
const mockSubmitExam = vi.fn();
const mockExamResult = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  getExam: (...a) => mockGetExam(...a),
  startExam: (...a) => mockStartExam(...a),
  answerQuestion: (...a) => mockAnswerQuestion(...a),
  submitExam: (...a) => mockSubmitExam(...a),
  examResult: (...a) => mockExamResult(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

const EXAM = {
  id: 1,
  title: 'آزمون میان‌ترم',
  description: 'آزمون آزمایشی',
  time_limit_minutes: 60,
  is_published: true,
  questions: [
    { id: 11, text: 'کدام لایه مسیریابی می‌کند؟', qtype: 'mcq', options: ['فیزیکی', 'شبکه', 'انتقال'], correct_option: 1, points: 2 },
    { id: 12, text: 'تفاوت TCP و UDP را توضیح دهید.', qtype: 'descriptive', points: 4 },
  ],
};

describe('TakeExam', () => {
  beforeEach(() => {
    setAuthUser(authUser.student);
    mockGetExam.mockResolvedValue(EXAM);
    mockStartExam.mockResolvedValue({ id: 7, deadline: new Date(Date.now() + 90_000).toISOString() });
    mockAnswerQuestion.mockResolvedValue({});
    mockSubmitExam.mockResolvedValue({});
    // پیش‌فرض: دانشجو پیش‌تر در آزمون شرکت نکرده است.
    mockExamResult.mockRejectedValue(new Error('no attempt'));
  });
  afterEach(() => { vi.useRealTimers(); });

  function renderTakeExam() {
    return render(
      <MemoryRouter initialEntries={['/exams/1/take']}>
        <Routes>
          <Route path="/exams/:id/take" element={<TakeExam />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  async function start() {
    renderTakeExam();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'شروع آزمون' }));
    await screen.findByText('پرسش 1: کدام لایه مسیریابی می‌کند؟');
  }

  it('shows the pre-start screen with the question count', async () => {
    renderTakeExam();
    expect(await screen.findByText('آزمون میان‌ترم')).toBeInTheDocument();
    expect(screen.getByText('تعداد پرسش‌ها: 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'شروع آزمون' })).toBeEnabled();
  });

  it('disables start before the availability window', async () => {
    mockGetExam.mockResolvedValue({
      ...EXAM,
      available_from: new Date(Date.now() + 3_600_000).toISOString(),
    });
    renderTakeExam();
    await screen.findByText('آزمون میان‌ترم');
    expect(await screen.findByText('آزمون هنوز شروع نشده است.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'شروع آزمون' })).toBeDisabled();
  });

  it('disables start after the availability window', async () => {
    mockGetExam.mockResolvedValue({
      ...EXAM,
      available_to: new Date(Date.now() - 3_600_000).toISOString(),
    });
    renderTakeExam();
    await screen.findByText('آزمون میان‌ترم');
    expect(await screen.findByText('مهلت شرکت در این آزمون به پایان رسیده است.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'شروع آزمون' })).toBeDisabled();
  });

  it('selecting an MCQ option marks it selected and saves the answer', async () => {
    await start();
    fireEvent.click(screen.getByText('شبکه'));
    const option = screen.getByText('شبکه').closest('label');
    expect(option.className).toContain('selected');
    const saveButtons = screen.getAllByRole('button', { name: 'ذخیره پاسخ این پرسش' });
    fireEvent.click(saveButtons[0]);
    await waitFor(() => expect(mockAnswerQuestion).toHaveBeenCalledWith(
      '1', { question_id: 11, selected_option: 1 },
    ));
    expect(await screen.findByText('پاسخ ذخیره شد.')).toBeInTheDocument();
  });

  it('counts down from the server deadline and shows the red state under 120s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    mockStartExam.mockResolvedValue({ id: 7, deadline: new Date('2026-01-01T10:01:30Z').toISOString() });
    renderTakeExam();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'شروع آزمون' }));
    await screen.findByText('پرسش 1: کدام لایه مسیریابی می‌کند؟');
    const pill = screen.getByText('01:30');
    expect(pill.className).toContain('danger');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText('01:29')).toBeInTheDocument();
  });

  it('auto-submits when the deadline passes', async () => {
    // Real timers here: a 2s deadline expires on its own in ~2s.
    mockStartExam.mockResolvedValue({ id: 7, deadline: new Date(Date.now() + 2000).toISOString() });
    renderTakeExam();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'شروع آزمون' }));
    await screen.findByText('پرسش 1: کدام لایه مسیریابی می‌کند؟');
    expect(screen.getByText('00:02')).toBeInTheDocument();
    await waitFor(() => expect(mockSubmitExam).toHaveBeenCalledWith('1'), { timeout: 5000 });
    // Note: the timer's "time's up" message is overwritten by the submit
    // success message, so the submitted screen shows the latter; and the
    // result fetch is rejected in this test, so the fallback text shows.
    expect(await screen.findByText('پاسخ‌ها با موفقیت ثبت شد.')).toBeInTheDocument();
    expect(screen.getByText('نتیجه آزمون پس از تصحیح استاد اعلام می‌شود.')).toBeInTheDocument();
  });

  it('final submit calls submitExam (only on the last question)', async () => {
    await start();
    // دکمه ثبت نهایی فقط در پرسش آخر دیده می‌شود.
    expect(screen.queryByRole('button', { name: 'ثبت نهایی پاسخ‌ها' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'پرسش بعدی' }));
    await screen.findByText('پرسش 2: تفاوت TCP و UDP را توضیح دهید.');
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی پاسخ‌ها' }));
    await waitFor(() => expect(mockSubmitExam).toHaveBeenCalledWith('1'));
    expect(await screen.findByText('پاسخ‌ها با موفقیت ثبت شد.')).toBeInTheDocument();
  });

  it('shows one question per page and saves the answer when moving on', async () => {
    await start();
    expect(screen.getByText('پرسش 1 از 2')).toBeInTheDocument();
    // پرسش دوم هنوز دیده نمی‌شود و دکمه قبلی غیرفعال است.
    expect(screen.queryByText('پرسش 2: تفاوت TCP و UDP را توضیح دهید.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'پرسش قبلی' })).toBeDisabled();
    fireEvent.click(screen.getByText('شبکه'));
    fireEvent.click(screen.getByRole('button', { name: 'پرسش بعدی' }));
    await waitFor(() => expect(mockAnswerQuestion).toHaveBeenCalledWith(
      '1', { question_id: 11, selected_option: 1 },
    ));
    await screen.findByText('پرسش 2: تفاوت TCP و UDP را توضیح دهید.');
    expect(screen.getByText('پرسش 2 از 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'پرسش قبلی' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'پرسش بعدی' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'پرسش قبلی' }));
    await screen.findByText('پرسش 1: کدام لایه مسیریابی می‌کند؟');
  });

  it('revisiting after submit shows the result instead of the start button', async () => {
    mockExamResult.mockResolvedValue({
      total_score: 2,
      status: 'graded',
      answers: [
        {
          id: 1,
          question: { id: 11, text: 'کدام لایه مسیریابی می‌کند؟', qtype: 'mcq', options: ['فیزیکی', 'شبکه', 'انتقال'], correct_option: 1, points: 2 },
          selected_option: 1, text: '', score: 2, is_graded: true,
        },
        {
          id: 2,
          question: { id: 12, text: 'تفاوت TCP و UDP را توضیح دهید.', qtype: 'descriptive', points: 4 },
          selected_option: null, text: 'توضیح من', score: null, is_graded: false,
        },
      ],
    });
    renderTakeExam();
    expect(await screen.findByText('نتیجه آزمون')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'شروع آزمون' })).not.toBeInTheDocument();
    expect(screen.getByText(/نمره کل:/)).toBeInTheDocument();
    expect(screen.getByText('وضعیت: تصحیح‌شده')).toBeInTheDocument();
    expect(screen.getByText('پاسخ شما: شبکه')).toBeInTheDocument();
    expect(screen.getByText('گزینه صحیح: شبکه')).toBeInTheDocument();
    expect(screen.getByText('پاسخ شما: توضیح من')).toBeInTheDocument();
  });

  it('waiting-grading result says the final result comes after grading', async () => {
    mockExamResult.mockResolvedValue({
      total_score: null,
      status: 'waiting_grading',
      answers: [
        {
          id: 2,
          question: { id: 12, text: 'تفاوت TCP و UDP را توضیح دهید.', qtype: 'descriptive', points: 4 },
          selected_option: null, text: 'توضیح من', score: null, is_graded: false,
        },
      ],
    });
    renderTakeExam();
    expect(await screen.findByText('نتیجه آزمون')).toBeInTheDocument();
    expect(screen.getByText('وضعیت: در انتظار تصحیح استاد')).toBeInTheDocument();
    expect(screen.getByText('نتیجه نهایی پس از تصحیح استاد اعلام می‌شود.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'شروع آزمون' })).not.toBeInTheDocument();
  });
});
