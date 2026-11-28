// ============================================================
//  TaskFlow — sw.js (service worker)
//  Solo se usa para mostrar las notificaciones de tareas por
//  vencer. Android Chrome no permite notificaciones de una
//  página web sin un service worker.
//  Al tocar la notificación, abre (o enfoca) el tablero.
// ============================================================

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if ("focus" in v) {
          v.navigate(destino).catch(() => {});
          return v.focus();
        }
      }
      return self.clients.openWindow(destino);
    }),
  );
});
