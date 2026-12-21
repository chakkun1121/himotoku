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
    // Abort oversized POSTs before formData() copies the files. Allow a
    // small margin for multipart boundaries and enforce exact sizes in the page.
    const destination=self.registration.scope+(beta?'?share=':'app/?share=')
    if(Number(e.request.headers.get('content-length'))>webLimitBytes+65536){
      e.respondWith(Response.redirect(destination+'oversize',303))
      return
    }
    const id = crypto.randomUUID()
    let finish
    e.waitUntil(new Promise(resolve => {
      const timer = setTimeout(() => finish(), 60000)
      finish = () => { clearTimeout(timer); shares.delete(id); resolve() }
    }))
    e.respondWith(e.request.formData().then(form => {
      const files = form.getAll('images').filter(f => f instanceof File && acceptedTypes.includes(f.type))
      if(files.reduce((total,f)=>total+f.size,0)>webLimitBytes){
        finish()
        return Response.redirect(destination+'oversize',303)
      }
      shares.set(id, {files, finish})
      return Response.redirect(destination+id, 303)
    }))
    return
  }
})
