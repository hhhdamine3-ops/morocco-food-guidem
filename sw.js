/* Offline shell: cache-first for the app files, network-first for everything else. */
const VERSION = "mg-3.1.0";
const CORE = [
  "./", "index.html", "manifest.json", "css/style.css",
  "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css", "vendor/markercluster/leaflet.markercluster.js",
  "vendor/markercluster/MarkerCluster.css", "vendor/markercluster/MarkerCluster.Default.css", "vendor/lucide.min.js",
  "vendor/fonts/cairo-arabic-wght-normal.woff2", "vendor/fonts/cairo-latin-wght-normal.woff2", "vendor/fonts/cairo-latin-ext-wght-normal.woff2",
  "vendor/fonts/reem-kufi-arabic-wght-normal.woff2", "vendor/fonts/reem-kufi-latin-wght-normal.woff2",
  "js/config.js", "js/cities.js", "js/data.js", "js/restaurants.js", "js/i18n-base.js", "js/i18n-extra.js", "js/i18n-v3.js", "js/prayer.js", "js/fx.js", "js/geo.js",
  "js/translate.js", "js/app.js", "js/views-a.js", "js/views-b.js", "js/boot.js",
  "assets/icons/icon.svg", "assets/icons/icon-192.png", "assets/icons/icon-512.png",
  "assets/img/brochettes.jpg", "assets/img/couscous.jpg", "assets/img/ftour.jpg", "assets/img/pastilla.jpg",
  "assets/img/pizza.jpg", "assets/img/seafood.jpg", "assets/img/tagine.jpg", "assets/img/tanjia.jpg"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // API responses must always reach the server; never serve stale cached API data.
  if (url.origin === location.origin && url.pathname.startsWith("/api/")) return;
  if (url.origin === location.origin) {
    // stale-while-revalidate: instant from cache, refreshed in the background
    e.respondWith(caches.open(VERSION).then(c => c.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()).catch(() => {}); return res; }).catch(() => hit || c.match("index.html"));
      return hit || net;
    })));
    return;
  }
  // map tiles / OSM / routing: network first, remember the last good answer for tiles
  if (/tile|arcgisonline|basemaps/.test(url.hostname)) {
    e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(VERSION + "-tiles").then(c => c.put(req, copy)).catch(() => {}); return res; }).catch(() => caches.match(req)));
  }
});
