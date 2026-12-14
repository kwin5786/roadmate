/* Roadmate's service worker.

   It caches nothing and intercepts nothing. Canon §3 says no offline support, on
   purpose, and this keeps it that way: every request still goes to the network, so
   this worker can never serve anyone a stale page. It exists for one reason — Chrome
   on Android will not offer a real "Install app" for a site that has no service
   worker, only an "Add to Home screen" shortcut that still opens inside the browser. */

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", function () {
  /* Deliberately empty: the browser handles the request as it normally would. */
});
