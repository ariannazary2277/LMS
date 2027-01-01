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
const mockDeleteExam = vi.fn();
const mockListAttempts = vi.fn();
const mockExamResult = vi.fn();
const mockDeleteMaterial = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  getCourse: (...a) => mockGetCourse(...a),
  listMaterials: (...a) => mockListMaterials(...a),
  createMaterial: vi.fn(),
  downloadMaterial: vi.fn(),
  deleteMaterial: (...a) => mockDeleteMaterial(...a),
  listRequests: (...a) => mockListRequests(...a),
  approveRequest: vi.fn(),
  rejectRequest: vi.fn(),
  grantAccess: vi.fn(),
  listExams: (...a) => mockListExams(...a),
  createExam: (...a) => mockCreateExam(...a),
  updateExam: (...a) => mockUpdateExam(...a),
  deleteExam: (...a) => mockDeleteExam(...a),
  listAttempts: (...a) => mockListAttempts(...a),
  examResult: (...a) => mockExamResult(...a),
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
    mockDeleteExam.mockClear();
    mockListAttempts.mockClear();
    mockExamResult.mockClear();
    mockDeleteMaterial.mockClear();
    mockDeleteMaterial.mockResolvedValue({});
    mockDeleteExam.mockResolvedValue({});
    mockListAttempts.mockResolvedValue(paged([]));
    mockExamResult.mockRejectedValue(new Error('no attempt'));
    mockGetCourse.mockResolvedValue(COURSE);
    mockListMaterials.mockResolvedValue(paged([
      { id: 7, title: 'جزوه فصل ۱', status: 'published', attachments: [] },
    ]));
    mockListRequests.mockResolvedValue(paged([]));
    mockCreateExam.mockResolvedValue({ id: 5 });
    mockUpdateExam.mockResolvedValue({ id: 1 });
    mockListExams.mockResolvedValue(paged([
      {
        id: 1, title: 'آزمون میان‌ترم', is_published: false, time_limit_minutes: 60,
        questions: [
          { id: 11, text: 'سؤال اول؟', qtype: 'mcq', options: ['الف', 'ب'], correct_option: 0, points: 2 },
        ],
      },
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

  it('admin sees a material delete button and deleting calls deleteMaterial', async () => {
    setAuthUser(authUser.admin);
    vi.stubGlobal('confirm', () => true);
    renderDetail();
    await screen.findByText('جزوه فصل ۱');
    const materialItem = screen.getByText('جزوه فصل ۱').closest('li');
    fireEvent.click(within(materialItem).getByRole('button', { name: 'حذف' }));
    await waitFor(() => expect(mockDeleteMaterial).toHaveBeenCalledWith('1', 7));
    expect(await screen.findByText('محتوا حذف شد.')).toBeInTheDocument();
  });

  it('owner professor sees a material delete button, students do not', async () => {
    renderDetail();
    await screen.findByText('جزوه فصل ۱');
    const materialItem = screen.getByText('جزوه فصل ۱').closest('li');
    expect(within(materialItem).getByRole('button', { name: 'حذف' })).toBeInTheDocument();
  });

  it('student sees no material delete button', async () => {
    setAuthUser(authUser.student);
    renderDetail();
    await screen.findByText('جزوه فصل ۱');
    const materialItem = screen.getByText('جزوه فصل ۱').closest('li');
    expect(within(materialItem).queryByRole('button', { name: 'حذف' })).not.toBeInTheDocument();
  });

  it('professor sees no take link, only grade and manage buttons', async () => {
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    expect(screen.queryByText('شرکت در آزمون')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'تصحیح' })).toBeInTheDocument();
    const examItem = screen.getByText('آزمون میان‌ترم').closest('li');
    expect(within(examItem).getByRole('button', { name: 'ویرایش' })).toBeInTheDocument();
    expect(within(examItem).getByRole('button', { name: 'حذف' })).toBeInTheDocument();
  });

  it('student who already attempted sees مشاهده نتیجه, not شرکت در آزمون', async () => {
    setAuthUser(authUser.student);
    mockExamResult.mockResolvedValue({ total_score: 2, status: 'graded' });
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    expect(await screen.findByText('مشاهده نتیجه')).toBeInTheDocument();
    expect(screen.queryByText('شرکت در آزمون')).not.toBeInTheDocument();
  });

  it('student who has not attempted sees شرکت در آزمون', async () => {
    setAuthUser(authUser.student);
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    expect(await screen.findByText('شرکت در آزمون')).toBeInTheDocument();
    expect(screen.queryByText('مشاهده نتیجه')).not.toBeInTheDocument();
  });

  it('admin sees exam delete and publish controls, no take link', async () => {
    setAuthUser(authUser.admin);
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    expect(screen.queryByText('شرکت در آزمون')).not.toBeInTheDocument();
    const examItem = screen.getByText('آزمون میان‌ترم').closest('li');
    expect(within(examItem).getByRole('button', { name: 'حذف' })).toBeInTheDocument();
    expect(within(examItem).getByRole('button', { name: 'انتشار' })).toBeInTheDocument();
  });

  it('deleting an exam calls deleteExam', async () => {
    vi.stubGlobal('confirm', () => true);
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    const examItem = screen.getByText('آزمون میان‌ترم').closest('li');
    fireEvent.click(within(examItem).getByRole('button', { name: 'حذف' }));
    await waitFor(() => expect(mockDeleteExam).toHaveBeenCalledWith(1));
    expect(await screen.findByText('آزمون حذف شد.')).toBeInTheDocument();
  });

  it('edit mode prefills the form and saves via updateExam', async () => {
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش' }));
    expect(screen.getByRole('button', { name: 'ذخیره تغییرات' })).toBeInTheDocument();
    expect(screen.getByLabelText('عنوان آزمون')).toHaveValue('آزمون میان‌ترم');
    expect(screen.getByLabelText('پرسش 1')).toHaveValue('سؤال اول؟');
    fireEvent.change(screen.getByLabelText('عنوان آزمون'), { target: { value: 'آزمون میان‌ترم (ویرایش‌شده)' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }));
    await waitFor(() => expect(mockUpdateExam).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        title: 'آزمون میان‌ترم (ویرایش‌شده)',
        questions: [expect.objectContaining({ text: 'سؤال اول؟' })],
      }),
    ));
    expect(await screen.findByText('آزمون ویرایش شد.')).toBeInTheDocument();
  });

  it('edit mode with attempts omits questions and shows the note', async () => {
    mockListAttempts.mockResolvedValue(paged([{ id: 9, student: { username: 'daneshjoo1' } }]));
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش' }));
    await screen.findByText('پس از شروع آزمون توسط دانشجویان، پرسش‌ها قابل تغییر نیستند؛ عنوان، توضیحات، زمان و بازه همچنان قابل ویرایش‌اند.');
    fireEvent.change(screen.getByLabelText('عنوان آزمون'), { target: { value: 'عنوان جدید' } });
    fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }));
    await waitFor(() => expect(mockUpdateExam).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: 'عنوان جدید' }),
    ));
    const payload = mockUpdateExam.mock.calls[0][1];
    expect(payload).not.toHaveProperty('questions');
  });

  it('cancel edit returns the form to create mode', async () => {
    renderDetail();
    await screen.findByText('آزمون میان‌ترم');
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش' }));
    expect(screen.getByRole('button', { name: 'ذخیره تغییرات' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'لغو ویرایش' }));
    expect(screen.getByRole('button', { name: 'ایجاد آزمون' })).toBeInTheDocument();
  });
});
