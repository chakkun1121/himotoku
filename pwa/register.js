if ('serviceWorker' in navigator) {
  const scope = new URL('./',document.currentScript.src)
  const worker = navigator.serviceWorker
  let controlled = !!worker.controller
  worker.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return }
    // Never replace a viewer that may have a pending file launch or unsaved edits.
    if (['/', '/download', '/download/', '/download/index.html'].includes(location.pathname)) location.reload()
    else {
      const label = document.querySelector('.options .build-label')
      if (label) label.textContent += '　次の起動で更新'
    }
  })
  worker.register(new URL('sw.js',scope), {scope: scope.href, updateViaCache: 'none'}).then(registration => {
    const check = () => {
      if (!document.hidden && navigator.onLine && !registration.installing)
        registration.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    window.addEventListener('pageshow', event => { if (event.persisted) check() })
    setInterval(check, 60 * 60 * 1000)
  }).catch(console.error)
}

if (document.querySelector('body > header')) {
  document.body.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    document.body.scrollBy({left: -e.deltaY * (e.deltaMode === 1 ? 16 : 1)})
  }, {passive: false})
}
