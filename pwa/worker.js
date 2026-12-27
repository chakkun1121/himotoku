// Cache a coherent build. A missing file or stale CDN response leaves the
// currently active worker untouched. User files and IIIF data stay out of it.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version)
    try {
      await cache.addAll(assets.map(([path, integrity]) =>
        new Request(path, {cache: 'reload', integrity})))
    } catch (error) {
      await caches.delete(version)
      throw error
    }
    await self.skipWaiting()
  })())
})
const ownCache = key => (beta ? /^himotoku-beta-[a-f0-9]{16}$/ : /^himotoku-[a-f0-9]{16}$/).test(key)
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // An open viewer can still request a lazy PDF or PNG module from the old build.
    const previous = (await caches.keys()).filter(k => ownCache(k) && k !== version)
    await Promise.all(previous.slice(0,-1).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})
const pages = new Map(beta ? [[base,base+'index.html'],[base+'index.html',base+'index.html']] : [
  ['/', '/index.html'], ['/index.html', '/index.html'],
  ['/download', '/download/index.html'], ['/download/', '/download/index.html'],
  ['/download/index.html', '/download/index.html'],
  ['/app', '/app/index.html'], ['/app/', '/app/index.html'], ['/app/index.html', '/app/index.html']
])
for (const [path] of assets) {
  if (!path.startsWith('/help/') || !path.endsWith('/index.html')) continue
  const route = path.slice(0, -'index.html'.length)
  pages.set(route, path)
  pages.set(route.slice(0,-1), path)
}
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const page = request.mode === 'navigate' && pages.get(url.pathname)
  if (!page && !assets.some(([path]) => new URL(path, self.location).href === url.href)
      && !url.pathname.startsWith(base+'assets/')) return
  event.respondWith((async () => {
    const cache = await caches.open(version)
    const hit = await cache.match(page || request)
    // The download page can change independently of an open viewer.
    if (page === '/download/index.html' || url.pathname === '/downloads.js') {
      try {
        const live = await fetch(request, {cache:'no-store'})
        if (live.ok || !hit) return live
      } catch (error) {
        if (!hit) throw error
      }
    }
    if (hit) return hit
    if (url.pathname.startsWith(base+'assets/')) {
      for (const key of await caches.keys()) {
        if (!ownCache(key) || key === version) continue
        const old = await (await caches.open(key)).match(request)
        if (old) return old
      }
    }
    return fetch(request)
  })())
})
