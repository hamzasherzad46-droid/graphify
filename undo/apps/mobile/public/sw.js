/*
 * UNDO's service worker. It does two things: shows a notification when the server sends one, and
 * opens the right screen when it's tapped. It caches nothing, so the app is always the latest copy.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** Only paths inside the app (never another site). */
function safePath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/';
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (err) {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'UNDO';
  const tag = typeof data.tag === 'string' && data.tag ? data.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === 'string' ? data.body : '',
      tag,
      // A newer message in the same chat replaces the older notification, and still alerts.
      renotify: !!tag,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      data: { url: safePath(data.url) },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const mine = windows.filter((w) => new URL(w.url).origin === self.location.origin);
      const target = mine.find((w) => w.focused) || mine.find((w) => w.visibilityState === 'visible') || mine[0];
      if (target) {
        await target.focus().catch(() => undefined);
        // The app moves to the screen itself, without reloading.
        target.postMessage({ type: 'undo.open', url: path });
        return;
      }
      await self.clients.openWindow(new URL(path, self.location.origin).href);
    })(),
  );
});
