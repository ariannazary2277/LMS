import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Notifications from './Notifications.jsx';
import { paged } from '../test/test-utils.jsx';

const mockListNotifications = vi.fn();
const mockMarkNotificationRead = vi.fn();
const mockGetVapidPublicKey = vi.fn();
const mockSubscribePush = vi.fn();
const mockUnsubscribePush = vi.fn();

vi.mock('../api.js', () => ({
  listNotifications: (...a) => mockListNotifications(...a),
  markNotificationRead: (...a) => mockMarkNotificationRead(...a),
  getVapidPublicKey: (...a) => mockGetVapidPublicKey(...a),
  subscribePush: (...a) => mockSubscribePush(...a),
  unsubscribePush: (...a) => mockUnsubscribePush(...a),
  extractError: (err) => err?.message || 'خطایی رخ داد',
}));

// A real base64url VAPID public key (87 chars, generated with `vapid --gen`).
const VAPID_KEY = 'BIwcV02pKCpSfPEuwAxs_Hcy6qE_zXhmM-CIfDIvXZfBb9ABXPohSnnHtg3RkhBVgLsHo555T6LpDY8sdrmqzmI';

const mockSubscription = {
  endpoint: 'https://push.example.com/endpoint-1',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
  toJSON() {
    return { endpoint: this.endpoint, keys: this.keys };
  },
  unsubscribe: vi.fn().mockResolvedValue(true),
};

const mockPushManager = {
  getSubscription: vi.fn(),
  subscribe: vi.fn(),
};

const mockRegistration = { pushManager: mockPushManager };

function setupPushSupport({ permission = 'granted', existing = null } = {}) {
  Object.defineProperty(window, 'PushManager', {
    value: function PushManager() {},
    configurable: true,
  });
  Object.defineProperty(window.navigator, 'serviceWorker', {
    value: {
      register: vi.fn().mockResolvedValue(mockRegistration),
      ready: Promise.resolve(mockRegistration),
    },
    configurable: true,
  });
  Object.defineProperty(window, 'Notification', {
    value: { permission, requestPermission: vi.fn().mockResolvedValue('granted') },
    configurable: true,
  });
  mockPushManager.getSubscription.mockResolvedValue(existing);
  mockPushManager.subscribe.mockResolvedValue(mockSubscription);
}

function renderNotifications() {
  return render(
    <MemoryRouter initialEntries={['/notifications']}>
      <Routes>
        <Route path="/notifications" element={<Notifications />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Notifications — Web Push (exam events only)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListNotifications.mockResolvedValue(paged([]));
    mockMarkNotificationRead.mockResolvedValue({ id: 1, is_read: true });
    mockGetVapidPublicKey.mockResolvedValue({ public_key: VAPID_KEY });
    mockSubscribePush.mockResolvedValue({});
    mockUnsubscribePush.mockResolvedValue({});
  });

  it('shows a clear message when the browser does not support push', async () => {
    renderNotifications();
    expect(
      await screen.findByText('مرورگر شما اعلان سیستم را پشتیبانی نمی‌کند.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /فعال‌سازی اعلان‌های سیستم/ })).not.toBeInTheDocument();
  });

  it('subscribes and saves the subscription when the button is clicked', async () => {
    setupPushSupport({ existing: null });
    renderNotifications();
    const button = await screen.findByRole('button', { name: /فعال‌سازی اعلان‌های سیستم/ });
    fireEvent.click(button);
    await waitFor(() => expect(mockGetVapidPublicKey).toHaveBeenCalled());
    expect(navigator.serviceWorker.register).toHaveBeenCalledWith('/sw.js');
    await waitFor(() => expect(mockPushManager.subscribe).toHaveBeenCalled());
    const subscribeArg = mockPushManager.subscribe.mock.calls[0][0];
    expect(subscribeArg.userVisibleOnly).toBe(true);
    expect(subscribeArg.applicationServerKey).toBeInstanceOf(Uint8Array);
    await waitFor(() => expect(mockSubscribePush).toHaveBeenCalledWith({
      endpoint: 'https://push.example.com/endpoint-1',
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
    }));
    expect(await screen.findByText('اعلان‌های سیستم برای آزمون‌ها فعال شد.')).toBeInTheDocument();
  });

  it('shows the disable button when already subscribed, and unsubscribes on click', async () => {
    setupPushSupport({ existing: mockSubscription });
    renderNotifications();
    const button = await screen.findByRole('button', { name: /خاموش کردن اعلان‌های سیستم/ });
    fireEvent.click(button);
    await waitFor(() => expect(mockUnsubscribePush).toHaveBeenCalledWith(
      'https://push.example.com/endpoint-1',
    ));
    expect(mockSubscription.unsubscribe).toHaveBeenCalled();
    expect(await screen.findByText('اعلان‌های سیستم خاموش شد.')).toBeInTheDocument();
  });

  it('does not subscribe when notification permission is denied', async () => {
    setupPushSupport({ permission: 'denied', existing: null });
    renderNotifications();
    const button = await screen.findByRole('button', { name: /فعال‌سازی اعلان‌های سیستم/ });
    fireEvent.click(button);
    expect(await screen.findByText(/دسترسی به اعلان‌ها در مرورگر رد شده است/)).toBeInTheDocument();
    expect(mockGetVapidPublicKey).not.toHaveBeenCalled();
    expect(mockPushManager.subscribe).not.toHaveBeenCalled();
  });
});
