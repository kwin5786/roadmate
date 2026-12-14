/* Roadmate's service worker.

   Canon §3, as narrowed in Session I: no offline WRITES, and no offline Supabase data
   through here. What this does keep is the app shell — the page, the manifest and the
   icons — so the app can still open in a dead patch instead of showing the browser's
   own "no internet" page. Without it the offline cache inside index.html is unreachable,
   because the browser never gets as far as running the page.

   Network-first, always. A working connection wins every time and the cache is refreshed
   from it, so nobody is ever served a stale page while they have signal. The cached copy
   is handed over only when the network has actually failed.

   It touches same-origin GETs only. Supabase (data, storage, realtime), Google Fonts and
   the Leaflet CDN are all other origins and pass straight through, untouched. Writes are
   never GETs, so nothing this worker does can affect saving. */

var CACHE = "roadmate-shell-v1";
/* The page is useless without the Supabase library, and that comes from a CDN. It is
   cached on first successful load rather than at install, because jsdelivr answers with
   a redirect and Cache.add() refuses those. jsdelivr sends CORS headers, so the response
   is a normal readable one, not opaque. */
var LIB = "cdn.jsdelivr.net/npm/@supabase/supabase-js";
var LIB_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable.png"
];

/* Stored by re-wrapping the body rather than with Cache.add(). The library URL answers
   with a redirect, and both Cache.add() and Cache.put() refuse a redirected response;
   a fresh Response built from the bytes has no such history. */
function stash(c, u) {
  return fetch(u, { cache: "reload" }).then(function (r) {
    if (!r || !r.ok) return;
    return r.blob().then(function (b) {
      return c.put(u, new Response(b, {
        status: 200,
        headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream" }
      }));
    });
  }).catch(function () {});
}

self.addEventListener("install", function (e) {
  // The library is precached here on purpose: it is requested before this worker ever
  // takes control, so the runtime handler below would never see it on a first visit —
  // and without it the page loads but cannot start.
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.concat([LIB_URL]).map(function (u) { return stash(c, u); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? Promise.resolve() : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;                       // writes are never touched
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  var ours = url.origin === self.location.origin;
  var lib = url.href.indexOf(LIB) >= 0;
  // Supabase data and storage, Google Fonts and the Leaflet CDN all pass straight through.
  // Fonts failing offline only costs the typeface; the library failing costs the whole app.
  if (!ours && !lib) return;

  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && (res.type === "basic" || res.type === "cors")) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        if (hit) return hit;
        // A navigation with nothing matching still gets the app, not the browser's error.
        if (req.mode === "navigate") return caches.match("./index.html");
        return Response.error();
      });
    })
  );
});
