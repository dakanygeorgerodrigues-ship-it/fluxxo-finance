// Fluxxo Service Worker — Rich OS Notifications & PWA shell support
const CACHE_NAME = 'fluxxo-shell-v2';
const APP_SHELL_ASSETS = ['/pwa-192x192.png', '/pwa-512x512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Display native OS notification triggered by the app
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_NOTIFICATION') return;

  const title = typeof data.title === 'string' && data.title ? data.title : 'Fluxxo';
  const body = typeof data.body === 'string' ? data.body : '';
  const tag = typeof data.tag === 'string' ? data.tag : 'fluxxo-alert';
  const targetView = typeof data.targetView === 'string' ? data.targetView : 'notifications';
  const alertId = typeof data.alertId === 'string' ? data.alertId : '';

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: Boolean(data.renotify),
    vibrate: [160, 70, 160],
    requireInteraction: Boolean(data.requireInteraction),
    actions: alertId
      ? [
          { action: 'open', title: 'Ver no Fluxxo' },
          { action: 'snooze', title: 'Lembrar amanhã' },
        ]
      : [{ action: 'open', title: 'Abrir Fluxxo' }],
    data: { targetView, alertId, url: `/?view=${encodeURIComponent(targetView)}` },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Support standard Web Push payloads if configured later
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Fluxxo',
    body: 'Você tem um alerta financeiro.',
    targetView: 'notifications',
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag || 'fluxxo-push',
      vibrate: [160, 70, 160],
      data: {
        targetView: payload.targetView,
        url: `/?view=${encodeURIComponent(payload.targetView)}`,
      },
    }),
  );
});

// Handle notification click and action buttons
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetView = notifData.targetView || 'notifications';
  const alertId = notifData.alertId || '';
  const targetUrl = notifData.url || '/';

  if (event.action === 'snooze' && alertId) {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'SNOOZE_ALERT', alertId });
        }
      }),
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NAVIGATE_VIEW', view: targetView });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
