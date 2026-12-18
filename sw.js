/* オフライン表示用の Service Worker
 * - 画面の骨組み（HTML・CSS・JS）：通信を優先し（更新がすぐ届き、HTML と JS の版がずれない）、圏外のときはキャッシュを返す
 * - 人物データ：通信を優先し、圏外のときはキャッシュを返す
 * - 画像・家紋・アイコン：キャッシュを優先する（一度見た画像は圏外でも表示できる）
 * 骨組みの一覧を変えたときは VERSION を上げる。
 */
const VERSION = 'v5';
const SHELL = `shell-${VERSION}`, DATA = 'data', IMG = 'img';
const SHELL_FILES = ['./', './index.html', './css/app.css', './js/app.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const networkFirst = async (req, name) => {
  const cache = await caches.open(name);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
};
const cacheFirst = async (req, name) => {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
};
const staleWhileRevalidate = async (req, name) => {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || Response.error();
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (/\/data\/(index\.json|p\/\d+\.json)$/.test(p)) return e.respondWith(networkFirst(req, DATA));
  if (/\/(img|kamon|icons)\//.test(p)) return e.respondWith(cacheFirst(req, IMG));
  if (req.mode === 'navigate') return e.respondWith(networkFirst(new Request(new URL('./index.html', self.registration.scope)), SHELL));
  e.respondWith(networkFirst(req, SHELL));
});
