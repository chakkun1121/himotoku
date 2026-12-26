import { stop } from './zoom'
import { zoom } from './commands'
import { drawMotion } from './motion'
import { type ViewerSession } from './session'

export function pinchAt(state: ViewerSession, factor: number, x: number, y: number) {
  if (
    !state.view ||
    state.pinching ||
    document.hidden ||
    !Number.isFinite(factor) ||
    factor <= 0 ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    document.elementFromPoint(x, y) !== state.canvas
  )
    return
  const rect = state.canvas.getBoundingClientRect()
  state.cursor = { x: x - rect.left, y: y - rect.top }
  stop(state)
  zoom(state, factor)
  drawMotion(state)
}

export function bindWheel(state: ViewerSession) {
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault()
    },
    state.capture
  )
  window.addEventListener(
    'himotoku-pinch',
    (e) => {
      const detail = (e as CustomEvent).detail
      if (Array.isArray(detail)) pinchAt(state, detail[0], detail[1], detail[2])
    },
    { signal: state.signal }
  )
  for (const name of ['gesturestart', 'gesturechange', 'gestureend']) {
    window.addEventListener(
      name,
      (event) => {
        event.preventDefault()
        const e = event as MouseEvent & { scale: number }
        if (name === 'gesturestart') state.gestureScale = e.target === state.canvas ? 1 : 0
        else if (name === 'gestureend') state.gestureScale = 0
        else if (state.gestureScale && e.scale > 0 && Number.isFinite(e.scale)) {
          pinchAt(state, e.scale / state.gestureScale, e.clientX, e.clientY)
          state.gestureScale = e.scale
        }
      },
      state.capture
    )
  }
  state.canvas.onwheel = (e) => {
    e.preventDefault()
    if (!state.view) return
    stop(state)
    state.cursor = { x: e.offsetX, y: e.offsetY }
    const { offset, top, zoom: oldZoom } = state.view
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? state.view.width : 1
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY)
    // Some WebViews convert Shift + wheel to horizontal deltas.
    if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const distance = e.deltaMode === 2 ? state.view.height : unit
      state.view.move(0, -(e.deltaY || e.deltaX) * distance)
    } else if (e.ctrlKey || e.metaKey || (!state.view.isScroll && !horizontal))
      zoom(state, Math.exp((-e.deltaY * unit) / 500))
    else state.view.move((horizontal ? -e.deltaX : e.deltaY) * unit)
    if (offset !== state.view.offset || top !== state.view.top || oldZoom !== state.view.zoom) drawMotion(state)
  }
}
