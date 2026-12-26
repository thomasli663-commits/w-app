// Keeps the whole app on the iPhone, so that it opens without a connection. The list and the version are
// written by tools/release.mjs whenever a file changes.

/* release:start */
const VERSION = "8dca7719f18b";
const FILES = [
  "./",
  "manifest.webmanifest",
  "style.css",
  "data/basic-foods.tsv",
  "fonts/barlow_regular.ttf",
  "fonts/barlow_semi_condensed_semibold.ttf",
  "fonts/barlow_semibold.ttf",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "js/app.js",
  "js/backup.js",
  "js/charts.js",
  "js/dates.js",
  "js/food-search.js",
  "js/format.js",
  "js/health.js",
  "js/log.js",
  "js/motivation.js",
  "js/nav.js",
  "js/nutrition.js",
  "js/products.js",
  "js/scanner.js",
  "js/screens/amounts.js",
  "js/screens/body.js",
  "js/screens/burn.js",
  "js/screens/data.js",
  "js/screens/days.js",
  "js/screens/foods.js",
  "js/screens/install.js",
  "js/screens/meals.js",
  "js/screens/motivation.js",
  "js/screens/scan.js",
  "js/screens/today.js",
  "js/store.js",
  "js/ui.js",
  "js/version.js",
  "vendor/htm-preact.js",
  "vendor/zxing-reader.js",
  "vendor/zxing_reader.wasm",
];
/* release:end */

const CACHE = `w-app-${VERSION}`;

self.addEventListener("install", (event) => {
  // Past the browser's own cache, which could still have the files of the version before.
  const load = (cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })));
  event.waitUntil(caches.open(CACHE).then(load));
});

self.addEventListener("activate", (event) => {
  const clean = async () => {
    // Other apps can be at the same address, so only our own old versions go.
    for (const name of await caches.keys()) if (name.startsWith("w-app-") && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  };
  event.waitUntil(clean());
});

self.addEventListener("message", ({ data }) => {
  if (data === "use now") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Open Food Facts is asked directly.
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  const answer = async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.mode === "navigate" ? "./" : request, { ignoreSearch: true });
    return saved ?? fetch(request);
  };
  event.respondWith(answer());
});
