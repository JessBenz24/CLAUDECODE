/* Jarvis : service worker minimal. Il permet l'installation de Jarvis comme application.
   Les données ne sont jamais mises en cache : le tableau reste toujours à jour. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => ev.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* réseau direct */ });
