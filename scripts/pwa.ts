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
const acceptedTypes = ${JSON.stringify(Object.keys((await Bun.file('public/manifest.webmanifest').json()).file_handlers[0].accept))}
${await Bun.file('packages/file-launch/share-worker.js').text()}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return
  const key = e.request.mode === 'navigate' ? './index.html' : e.request
  e.respondWith(caches.open(version).then(cache => cache.match(key)).then(res => res || fetch(e.request)))
})
`)
