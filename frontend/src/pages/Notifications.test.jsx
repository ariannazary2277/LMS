import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Notifications from './Notifications.jsx';
import { paged } from '../test/test-utils.jsx';

const mockListNotifications = vi.fn();
const mockMarkNotificationRead = vi.fn();

vi.mock('../api.js', () => ({
  listNotifications: (...a) => mockListNotifications(...a),
  markNotificationRead: (...a) => mockMarkNotificationRead(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

function renderNotifications() {
  return render(
    <MemoryRouter initialEntries={['/notifications']}>
      <Routes>
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/courses/:id" element={<div>صفحه دوره تست</div>} />
        <Route path="/exams" element={<div>فهرست آزمون‌های تست</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListNotifications.mockResolvedValue(paged([
      { id: 1, title: 'محتوای جدید در دوره', message: 'متن ۱', is_read: false, link: '/courses/3', created_at: '2026-01-01T00:00:00Z' },
      { id: 2, title: 'بدون لینک', message: 'متن ۲', is_read: false, link: '', created_at: '2026-01-01T00:00:00Z' },
      { id: 3, title: 'لینک خارجی', message: 'متن ۳', is_read: true, link: 'https://example.com/x', created_at: '2026-01-01T00:00:00Z' },
    ]));
    mockMarkNotificationRead.mockResolvedValue({ id: 1, is_read: true });
  });

  it('clicking a notification marks it read and navigates to its link', async () => {
    renderNotifications();
    await screen.findByText('محتوای جدید در دوره');
    fireEvent.click(screen.getByText('محتوای جدید در دوره'));
    await waitFor(() => expect(mockMarkNotificationRead).toHaveBeenCalledWith(1));
    expect(await screen.findByText('صفحه دوره تست')).toBeInTheDocument();
  });

  it('a notification without a link is marked read but does not navigate', async () => {
    renderNotifications();
    await screen.findByText('بدون لینک');
    fireEvent.click(screen.getByText('بدون لینک'));
    await waitFor(() => expect(mockMarkNotificationRead).toHaveBeenCalledWith(2));
    expect(screen.getByText('اعلان‌ها')).toBeInTheDocument();
    expect(screen.queryByText('صفحه دوره تست')).not.toBeInTheDocument();
  });

  it('an external link is never navigated to', async () => {
    renderNotifications();
    await screen.findByText('لینک خارجی');
    fireEvent.click(screen.getByText('لینک خارجی'));
    // Already read, so no mark-read call; and no navigation happens.
    expect(mockMarkNotificationRead).not.toHaveBeenCalled();
    expect(screen.getByText('اعلان‌ها')).toBeInTheDocument();
    expect(screen.queryByText('صفحه دوره تست')).not.toBeInTheDocument();
  });

  it('shows a "مشاهده" hint on linked notifications only', async () => {
    renderNotifications();
    await screen.findByText('محتوای جدید در دوره');
    expect(screen.getAllByText(/مشاهده/).length).toBe(1);
  });

  it('dispatches a badge-refresh event after marking a notification read', async () => {
    const seen = [];
    const onEvent = () => seen.push(true);
    window.addEventListener('lms:notifications-read', onEvent);
    try {
      renderNotifications();
      await screen.findByText('محتوای جدید در دوره');
      fireEvent.click(screen.getByText('محتوای جدید در دوره'));
      await waitFor(() => expect(mockMarkNotificationRead).toHaveBeenCalledWith(1));
      await waitFor(() => expect(seen.length).toBeGreaterThan(0));
    } finally {
      window.removeEventListener('lms:notifications-read', onEvent);
    }
  });
});
