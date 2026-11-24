/* Notificaciones push de SoulForms.
 *
 * Lo importa el service worker que genera vite-plugin-pwa
 * (vite.config.ts → workbox.importScripts). Corre aunque la app esté cerrada.
 * Si se cambia este archivo, subir el ?v= en vite.config.ts para que los
 * navegadores lo vuelvan a descargar.
 */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'SoulForms', {
      body: data.body || '',
      icon: '/pwa-icon-192.png',
      data: { url: sameOriginPath(data.url) },
      tag: data.tag || 'soulforms',
      renotify: true,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = sameOriginPath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (!('focus' in client)) continue;
        await client.focus();
        if ('navigate' in client) {
          // navigate() falla en ventanas que este SW no controla: se ignora y
          // al menos queda enfocada la app.
          await client.navigate(url).catch(() => undefined);
        }
        return;
      }
      return self.clients.openWindow(url);
    }),
  );
});

/** Solo rutas internas de la app; cualquier otra cosa abre la raíz. */
function sameOriginPath(url) {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : '/';
}
