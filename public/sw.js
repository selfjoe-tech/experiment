/* Goongram's first service worker is deliberately network-only.
 * It never intercepts requests or writes pages, media, credentials, or
 * earnings information into Cache Storage. The existing network and
 * ad-loading behavior is therefore retained. Offline playback is not offered.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});
