// Service worker VeVit Ateliéru: kreslení bez internetu.
// Ukládá jen stránku plátna, seznam kreseb a soubory aplikace. API, portfolio, Zákulisí ani zprávy z Discordu
// do mezipaměti nikdy nejdou. Kresby samotné jsou v IndexedDB (lib/studio/draw/storage.ts).

const PAGES = "studio-pages-v1";
const ASSETS = "studio-assets-v1";
const MAX_ASSETS = 220;
const OFFLINE_PAGES = ["/atelier/platno", "/atelier/kresby"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("studio-") && k !== PAGES && k !== ASSETS) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Stránka se ozve, až když opravdu běží: zamčená nebo chybová se tak neuloží.
self.addEventListener("message", (e) => {
  const d = e.data;
  if (d?.type === "forget") { e.waitUntil(caches.delete(PAGES)); return; }
  if (d?.type !== "keep" || !OFFLINE_PAGES.includes(d.url)) return;
  e.waitUntil((async () => {
    const res = await fetch(d.url, { credentials: "same-origin" }).catch(() => null);
    if (!res?.ok || res.redirected) return;
    const html = await res.clone().text();
    await (await caches.open(PAGES)).put(d.url, res);
    // Soubory, na které se stránka odkazuje, ať jde otevřít i hned napoprvé bez signálu.
    const files = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? [])];
    await Promise.all(files.map((f) => asset(new Request(f)).catch(() => undefined)));
  })());
});

async function asset(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(k);
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Názvy těchhle souborů se mění s obsahem, uložený soubor je proto vždycky správný.
  if (url.pathname.startsWith("/_next/static/")) { e.respondWith(asset(e.request)); return; }
  if (e.request.mode === "navigate" && OFFLINE_PAGES.includes(url.pathname)) {
    e.respondWith(fetch(e.request).catch(async () => (await (await caches.open(PAGES)).match(url.pathname)) ?? Response.error()));
  }
});
