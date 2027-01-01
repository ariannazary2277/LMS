// Fired after a notification is marked read anywhere in the app, so the
// nav-bar unread badge (owned by Layout) can refresh without a page
// reload. No polling: readers dispatch this event once, after a
// successful mark-read, and Layout reloads its badge count.
export const NOTIFICATIONS_READ_EVENT = 'lms:notifications-read';

export function dispatchNotificationsRead() {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT));
}
