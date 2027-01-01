// Service worker for exam Web Push notifications only.
//
// The backend sends a push only for exam events (a new exam is published
// or a grading result is ready); every other notification stays in-app.
// This worker does nothing else — no caching, no offline behaviour.
//
// Payload from the server: { title, body, url } where url is the
// in-app destination (e.g. /exams/3/take or /exams).
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'اعلان آزمون';
  const url = data.url || '/exams';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      data: { url },
      tag: 'lms-exam',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/exams';
  const target = new URL(url, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === target && 'focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    }),
  );
});
