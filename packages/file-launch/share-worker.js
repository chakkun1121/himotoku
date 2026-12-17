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
      const files = form.getAll('images').filter(f => f instanceof File && acceptedTypes.includes(f.type))
      shares.set(id, {files, finish})
      return Response.redirect(self.registration.scope + (beta ? '?share=' : 'app/?share=') + id, 303)
    }))
    return
  }
})
