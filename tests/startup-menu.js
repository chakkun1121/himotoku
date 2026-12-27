// Poll one step at a time. A navigation callback can precede the first render.
(() => {
  const visible = (el) => {
    if (!el || el.hidden || getComputedStyle(el).visibility !== 'visible') return false
    const { width, height, left, top } = el.getBoundingClientRect()
    if (width <= 0 || height <= 0) return false
    return el.contains(document.elementFromPoint(left + width / 2, top + height / 2))
  }
  const open = document.querySelector('main .cover button.open')
  const menu = document.querySelector('main .open-panel')
  if (!menu || !open) return 'waiting for viewer'
  if (window.menuTestClosed) {
    return menu.hidden && visible(open) ? 'ok' : 'waiting for cover to return'
  }
  if (!window.menuTestOpened) {
    if (!menu.hidden) return 'unexpected menu on startup'
    if (!visible(open) || !open.onclick) return 'waiting for open button'
    open.click()
    window.menuTestOpened = true
    return 'clicked open'
  }
  const close = menu.querySelector('.close-open')
  if (menu.hidden || !visible(menu.querySelector('.local-file')) || !visible(close)) {
    return 'waiting for menu controls'
  }
  close.click()
  window.menuTestClosed = true
  return 'clicked close'
})()
