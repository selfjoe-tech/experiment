/* Goongram's first service worker is deliberately network-only.
 * It never intercepts requests or writes pages, media, credentials, or
 * earnings information into Cache Storage. The existing network and
 * ad-loading behavior is therefore retained. Offline playback is not offered.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

// Notification clicks are limited to Messages and internal watch paths. No media or page cache.
self.addEventListener("notificationclick",event=>{event.notification.close();if(event.notification.data?.kind==="messages"){event.waitUntil(self.clients.openWindow("https://messages.goongram.com/"));return;}const path=event.notification.data?.path;const safe=typeof path==="string"&&/^\/watch\/(?:[a-z0-9]+-)*[1-9][0-9]*$/.test(path)?path:"/";const target=new URL(safe,self.location.origin).href;event.waitUntil((async()=>{const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});const client=clients.find(c=>new URL(c.url).origin===self.location.origin);if(client){await client.navigate(target);await client.focus();}else await self.clients.openWindow(target);})());});
