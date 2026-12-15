import { createHash } from 'node:crypto'
const files = (await Array.fromAsync(new Bun.Glob('**/*').scan({cwd:'dist',onlyFiles:true})))
  .filter(file => file !== 'sw.js').sort()
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(await Bun.file('dist/'+file).bytes())
const key='himotoku-'+hash.digest('hex').slice(0,16)
await Bun.write('dist/sw.js',`
const version = '${key}'
const assets = ${JSON.stringify(files.map(f=>'./'+f))}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(version).then(cache => cache.addAll(assets)))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k.startsWith('himotoku-') && k !== version).map(k => caches.delete(k))))
    .then(() => self.clients.claim()))
})
// Keep incoming shares only in memory, until the newly opened page consumes them.
const shares = new Map()
self.addEventListener('message', e => {
  const share = shares.get(e.data?.share)
  if (!share || !e.ports.length) return
  e.ports[0].postMessage(share.files)
  share.finish()
})
self.addEventListener('fetch', e => {
  if (e.request.method === 'POST' && e.request.url === new URL('share', self.registration.scope).href) {
    const id = crypto.randomUUID()
    let finish
    e.waitUntil(new Promise(resolve => {
      const timer = setTimeout(() => finish(), 60000)
      finish = () => { clearTimeout(timer); shares.delete(id); resolve() }
    }))
    e.respondWith(e.request.formData().then(form => {
      const files = form.getAll('images').filter(f => f instanceof File && f.type.startsWith('image/'))
      shares.set(id, {files, finish})
      return Response.redirect(self.registration.scope + '?share=' + id, 303)
    }))
    return
  }
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  const key = e.request.mode === 'navigate' ? './index.html' : e.request
  e.respondWith(caches.open(version).then(cache => cache.match(key)).then(res => res || fetch(e.request)))
})
`)
