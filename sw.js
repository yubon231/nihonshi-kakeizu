/* オフライン表示用の Service Worker
 * - 画面の骨組み（HTML・CSS・JS）：通信を優先し（更新がすぐ届き、HTML と JS の版がずれない）、圏外のときはキャッシュを返す
 * - 人物データ：通信を優先し、圏外のときはキャッシュを返す
 * - 画像・家紋・アイコン：キャッシュを優先する（一度見た画像は圏外でも表示できる）
 * - 通信で取るときは HTTP キャッシュを使わず、サーバーに確かめる（cache: 'no-cache'。変わっていなければ 304 で軽い）。
 *   GitHub Pages は max-age=600 を付けるので、これがないと公開直後の通常の再読み込みで古い版が出る（T945）
 * - 新しい版が有効になったとき、古い版で開いているページを1回だけ開き直す（T945）
 * sw.js を変えたときは VERSION を上げる。
 */
const VERSION = 'v8';
const SHELL = `shell-${VERSION}`, DATA = 'data', IMG = 'img';
const SHELL_FILES = ['./', './index.html', './css/app.css', './js/app.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('shell-') && k !== SHELL);
    await Promise.all(old.map(k => caches.delete(k)));
    // 家康の旧版は同じURLで配信していた。無紋版への更新時にこの2枚だけ失効させる。
    const images = await caches.open(IMG);
    for (const kind of ['portrait','thumb']) {
      await images.delete(new URL('img/' + kind + '/tokugawa-ieyasu.webp', self.registration.scope).href, {ignoreSearch:true});
    }
    await self.clients.claim();
    // 古い版から更新したときだけ、開いているページを新しい版で開き直す（初めて入れたときは開き直さない）
    if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
  })());
});

const networkFirst = async (req, name) => {
  const cache = await caches.open(name);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) { await cache.delete(req, { ignoreSearch: true }); cache.put(req, res.clone()); } // ?v= の古い版を残さない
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
  const res = await fetch(req, {cache:'no-cache'});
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
  if (p === new URL('./nenpyo.html', self.registration.scope).pathname) return e.respondWith(networkFirst(req, SHELL));
  if (req.mode === 'navigate') return e.respondWith(networkFirst(new Request(new URL('./index.html', self.registration.scope)), SHELL));
  e.respondWith(networkFirst(req, SHELL));
});
