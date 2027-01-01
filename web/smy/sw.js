/* global self, caches */
// B110: eski SMY ilovasi alohida tizimga ko'chdi (https://smy.itcode.uz).
// Telefonga o'rnatilgan eski PWA shu faylni yangilanish sifatida oladi: o'z keshini tozalaydi,
// o'zini o'chiradi va ochiq oynani yangi manzilga yuboradi. Boshqa ilovalar keshiga tegmaydi.
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.includes('/smy/')).map((k) => caches.delete(k)));
      await self.registration.unregister();
      const wins = await self.clients.matchAll({ type: 'window' });
      await Promise.all(wins.map((c) => c.navigate('https://smy.itcode.uz/')));
    })(),
  );
});
