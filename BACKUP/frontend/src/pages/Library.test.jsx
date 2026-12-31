import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import Library from './Library.jsx';
import { mockAuth, setAuthUser, authUser, paged, renderWithRouter } from '../test/test-utils.jsx';

const mockListResources = vi.fn();
const mockGetResource = vi.fn();
const mockDownloadResource = vi.fn();
const mockCreateResource = vi.fn();
const mockDeleteResource = vi.fn();

vi.mock('../auth.jsx', () => ({
  useAuth: () => mockAuth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../api.js', () => ({
  listResources: (...a) => mockListResources(...a),
  getResource: (...a) => mockGetResource(...a),
  downloadResource: (...a) => mockDownloadResource(...a),
  createResource: (...a) => mockCreateResource(...a),
  deleteResource: (...a) => mockDeleteResource(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

const withFile = { id: 1, title: 'کتاب شبکه', author: 'Kurose', category: 'book', description: 'مرجع', uploaded_by: { id: 2, username: 'ostad1' }, files: [{ id: 1, original_name: 'book.pdf' }] };
const withoutFile = { id: 2, title: 'جزوه قدیمی', author: 'استاد', category: 'notes', description: 'جزوه', files: [] };

describe('Library', () => {
  beforeEach(() => {
    mockListResources.mockResolvedValue(paged([withFile, withoutFile]));
    mockGetResource.mockResolvedValue(withFile);
    mockDownloadResource.mockResolvedValue({ data: new Blob(['x']) });
    mockCreateResource.mockResolvedValue({ id: 3 });
    mockDeleteResource.mockClear();
    mockDeleteResource.mockResolvedValue({});
    vi.stubGlobal('confirm', () => true);
  });

  it('category dropdown shows all Persian labels', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    for (const label of ['همه دسته‌ها', 'کتاب', 'مقاله', 'جزوه', 'ویدیو', 'سایر']) {
      expect(options).toContain(label);
    }
  });

  it('shows the download button only when a resource has files', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    const buttons = screen.getAllByRole('button', { name: 'دانلود' });
    expect(buttons).toHaveLength(1);
    expect(screen.getByText('جزوه قدیمی')).toBeInTheDocument();
  });

  it('detail view shows the Persian category and a download button', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    fireEvent.click(screen.getAllByRole('button', { name: 'مشاهده جزئیات' })[0]);
    await waitFor(() => expect(mockGetResource).toHaveBeenCalledWith(1));
    expect(await screen.findByText('دسته‌بندی: کتاب')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'دانلود منبع' })).toBeInTheDocument();
  });

  it('search submits the chosen category', async () => {
    setAuthUser(authUser.student);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    const form = screen.getByRole('button', { name: 'جست‌وجو' }).closest('form');
    const selects = within(form).getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'notes' } });
    fireEvent.click(screen.getByRole('button', { name: 'جست‌وجو' }));
    await waitFor(() => expect(mockListResources).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'notes' }),
    ));
  });

  it('upload form is shown to professors but not to students', async () => {
    setAuthUser(authUser.professor);
    const { unmount } = renderWithRouter(<Library />);
    await screen.findByText('افزودن منبع به کتابخانه');
    unmount();
    setAuthUser(authUser.student);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    expect(screen.queryByText('افزودن منبع به کتابخانه')).not.toBeInTheDocument();
  });

  it('admin sees a delete button and deleting calls deleteResource', async () => {
    setAuthUser(authUser.admin);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    await waitFor(() => expect(mockDeleteResource).toHaveBeenCalledWith(1));
    expect(await screen.findByText('منبع حذف شد.')).toBeInTheDocument();
  });

  it('owner professor sees a delete button, students do not', async () => {
    setAuthUser(authUser.professor);
    const { unmount } = renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    expect(screen.getAllByRole('button', { name: 'حذف' }).length).toBeGreaterThan(0);
    unmount();
    setAuthUser(authUser.student);
    renderWithRouter(<Library />);
    await screen.findByText('کتاب شبکه');
    expect(screen.queryByRole('button', { name: 'حذف' })).not.toBeInTheDocument();
  });
});
