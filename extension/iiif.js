(() => {
  if (window !== window.top || location.hash === '#raw') return
  const mime = document.contentType.split(';',1)[0].trim()
  if (!/^(?:(?:application|text)\/(?:[^/;\s]+\+)?json|text\/plain)$/i.test(mime)) return

  function httpId(id) {
    if (typeof id !== 'string') return false
    try {
      const url = new URL(id)
      return /^https?:$/.test(url.protocol) && !url.username && !url.password
    } catch { return false }
  }

  function matches(item, context) {
    if (typeof context !== 'string') return false
    const api = /^https?:\/\/iiif\.io\/api\/(presentation|image)\/([23])\/context\.json$/.exec(context)
    if (!api) return false
    const v3 = api[2] === '3'
    if (!httpId(v3 ? item.id : item['@id'])) return false
    if (api[1] === 'presentation') {
      return v3 ? item.type === 'Manifest' && Array.isArray(item.items)
        : item['@type'] === 'sc:Manifest' && Array.isArray(item.sequences)
    }
    const type = v3 ? item.type : item['@type']
    return (type === undefined || type === 'ImageService'+api[2]) &&
      [item.width,item.height].every(n => Number.isSafeInteger(n) && n > 0)
  }

  // Read the browser's JSON document in place. No second request or changes to the page.
  const source = new URL(location.href)
  if (!httpId(source.href)) return
  const text = document.querySelector('pre')?.textContent ?? document.body?.textContent
  if (!text || !/^\s*\{/.test(text)) return
  let item
  try { item = JSON.parse(text) } catch { return }
  const context = item['@context']
  if (!(Array.isArray(context) ? context : [context]).some(value => matches(item,value))) return

  // Do not pass common access credentials from private or signed links to the viewer.
  for (const key of source.searchParams.keys()) {
    if (/(?:^|[-_.])(token|key|apikey|signature|sig|auth|password|credential|session)(?:$|[-_.])/i.test(key)) return
  }
  source.hash = ''
  const beta = chrome.runtime.getManifest().version_name?.includes('-beta.')
  const viewer = new URL(beta ? '/app-beta/' : '/app/', 'https://himotoku.chakkun1121.com')
  viewer.searchParams.set('iiif',source.href)
  location.replace(viewer.href)
})()
