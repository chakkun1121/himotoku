if ('serviceWorker' in navigator) {
  const worker = navigator.serviceWorker
  let controlled = !!worker.controller
  worker.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return }
    // Never replace a viewer that may have a pending file launch or unsaved edits.
    if (location.pathname === '/') location.reload()
    else {
      const label = document.querySelector('.options .build-label')
      if (label) label.textContent += '　次の起動で更新'
    }
  })
  worker.register('/sw.js', {scope: '/', updateViaCache: 'none'}).then(registration => {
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
