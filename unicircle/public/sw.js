/* UniCircle notifications for the web app. It only shows notifications and opens the app when one
   is tapped: it doesn't cache pages or see anything else. Every push shows a notification (iPhone
   requires that). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let note = {};
  try {
    note = event.data ? event.data.json() : {};
  } catch (e) {
    note = { body: event.data ? event.data.text() : '' };
  }
  const tag = typeof note.tag === 'string' && note.tag ? note.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(note.title || 'UniCircle', {
      body: note.body || '',
      tag,
      renotify: !!tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: note.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever an address inside the app.
  let url = '/';
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
    if (u.origin === self.location.origin) url = u.pathname;
  } catch (e) {}
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of open) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        client.postMessage({ type: 'open', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
