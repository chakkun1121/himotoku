(() => {
  if (window !== window.top || location.hash || location.search ||
      !/^(application\/(ld\+)?json|text\/json)$/i.test(document.contentType) ||
      !/\/(manifest(\.json)?|info\.json)\/?$/i.test(location.pathname)) return

  // Only hide the raw JSON while it is being classified. Restore it on failure.
  const original = location.href
  const root = document.documentElement
  const restore = () => { if (root) root.style.removeProperty('visibility') }
  if (root) root.style.visibility = 'hidden'
  const timeout = setTimeout(restore, 2500)
  window.addEventListener('pagehide', restore, {once:true})
  function inspect() {
    if (location.href !== original) return
    const text = document.querySelector('pre')?.textContent || document.body?.textContent
    if (!text || text.length > 16 * 1024 * 1024) return
    let item
    try { item = JSON.parse(text) } catch { return }
    if (!item || ![item.id,item['@id']].some(x=>typeof x==='string')) return
    const contexts = [item['@context']].flat().filter(x=>typeof x==='string')
    const manifest = contexts.some(x=>/^https?:\/\/iiif\.io\/api\/presentation\/[23]\/context\.json$/.test(x))
      && ((item.type === 'Manifest' && Array.isArray(item.items)) ||
          (item['@type'] === 'sc:Manifest' && Array.isArray(item.sequences)))
    const image = contexts.some(x=>/^https?:\/\/iiif\.io\/api\/image\/[23]\/context\.json$/.test(x))
      && Number.isInteger(item.width) && item.width>0 && Number.isInteger(item.height) && item.height>0
    if (!manifest && !image) return
    const beta = chrome.runtime.getManifest().version_name?.includes('-beta.')
    const viewer = new URL(beta ? '/app-beta/' : '/app/', 'https://himotoku.chakkun1121.com')
    viewer.searchParams.set('iiif',original)
    location.replace(viewer.href)
    return true
  }
  function run() {
    let redirected = false
    try { redirected = inspect() }
    finally {
      if (!redirected) {
        clearTimeout(timeout)
        restore()
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',run,{once:true})
  else run()
})()
