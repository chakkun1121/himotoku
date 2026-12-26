import { releasePreview } from './preview'
import { sizeCanvas } from '../canvas'
import { type ViewerSession } from './session'

export function draw(state: ViewerSession): void {
  if (!state.view || document.hidden) return
  if (state.cachedView && !state.cachedView.loaded) {
    state.navigatorUI.hideHold()
    return state.cachedView.tiles.draw(state.ctx, state.view, draw.bind(null, state))
  }
  if (!state.current) return
  state.editor.paint(state.ctx, state.view, state.painter)
  if (state.cachedView) {
    if (!state.painter.ready && !state.message.textContent) return
    releasePreview(state)
  }
  state.recents.painted()
  state.navigatorUI.draw(state.view, state.ctx, state.editor.image, state.editor.edit, state.painter)
  const count = state.current.gallery?.names.length ?? 0
  const text = state.view.isScroll
    ? (state.view.progress * 100).toFixed(1) + '%'
    : count > 1
      ? `${(state.current.position ?? 0) + 1}／${count}`
      : ''
  if (state.status.textContent !== text) state.status.textContent = text
}

export function resize(state: ViewerSession) {
  // Ignore zero-sized intermediate layouts during rotation or split-screen.
  if (state.root.clientWidth <= state.nav.offsetWidth || !state.root.clientHeight) return
  const editorWidth =
    state.get('.adjustments-panel').offsetWidth ||
    (state.root.classList.contains('edit-mode') ? state.get('.saving-panel').offsetWidth : 0)
  const w = Math.max(1, state.root.clientWidth - state.nav.offsetWidth - editorWidth)
  state.root.style.setProperty('--edit-width', editorWidth + 'px')
  const h = state.root.clientHeight - state.navigatorUI.layout(state.view, w)
  if (h <= 0) return
  state.canvas.style.width = w + 'px'
  state.canvas.style.height = h + 'px'
  state.root.style.setProperty('--tool-width', state.nav.offsetWidth + 'px')
  state.root.style.setProperty('--dock-height', state.root.clientHeight - h + 'px')
  const pixels = /Android|iPhone|iPad/.test(navigator.userAgent)
    ? 2400000
    : state.current?.image.remote
      ? 4000000
      : 8400000
  const ratio = Math.min(devicePixelRatio, Math.sqrt(pixels / (w * h)))
  const width = Math.max(1, Math.round(w * ratio)),
    height = Math.max(1, Math.round(h * ratio))
  if (state.canvas.width !== width || state.canvas.height !== height) {
    state.painter.remote.beforeResize()
    sizeCanvas(state.canvas, width, height)
  }
  state.ctx.setTransform(state.canvas.width / w, 0, 0, state.canvas.height / h, 0, 0)
  if (state.view) state.view.resize(w, h)
  draw(state)
}

export function bindDrawing(state: ViewerSession) {
  state.canvas.addEventListener(
    'contextrestored',
    () => {
      state.painter.remote.invalidate()
      resize(state)
    },
    { signal: state.signal }
  )
  state.observer.observe(state.root)
  state.observer.observe(state.get('.adjustments-panel'), { box: 'border-box' })
  state.observer.observe(state.get('.saving-panel'), { box: 'border-box' })
  state.observer.observe(state.nav, { box: 'border-box' })
  state.observer.observe(state.get('.navigation'), { box: 'border-box' })
}
