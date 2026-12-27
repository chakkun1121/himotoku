import {preferences} from '../preferences'
import { Viewport } from '../../core'
import { drawMotion } from './motion'
import { draw, resize } from './drawing'
import { syncStatus } from './status'
import { type ViewerSession } from './session'

export function stop(state: ViewerSession) {
  cancelAnimationFrame(state.animation)
  state.canvas.classList.remove('tap-zoom')
}

export function tapZoom(state: ViewerSession, x: number, y: number) {
  if (!state.view) return
  stop(state)
  const v = state.view
  const { width, height, zoom, offset, top } = v
  const target = Object.assign(new Viewport(width, height, v.aspect, v.threshold), { zoom, offset, top })
  target.doubleTap({ x, y })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const start = performance.now()
  function tick(now: number) {
    if (v !== state.view || v.width !== width || v.height !== height || state.signal.aborted) return stop(state)
    const t = reduced ? 1 : Math.min(1, Math.max(0, (now - start) / 220))
    const smooth = 1 - (1 - t) ** 3
    // Interpolate from fixed endpoints so rounding never accumulates.
    const mix = (a: number, b: number) => (t === 1 ? b : a + (b - a) * smooth)
    v.zoom = mix(zoom, target.zoom)
    v.offset = mix(offset, target.offset)
    v.top = mix(top, target.top)
    v.move(0)
    if (t < 1) {
      drawMotion(state)
      state.animation = requestAnimationFrame(tick)
    } else {
      state.canvas.classList.remove('tap-zoom')
      draw(state)
    }
  }
  state.canvas.classList.add('tap-zoom')
  tick(start)
}

export function reset(state: ViewerSession, initialProgress = 0) {
  if (state.cachedView && !state.cachedView.loaded) {
    state.view = new Viewport(
      state.root.clientWidth,
      state.root.clientHeight,
      state.cachedView.tiles.width / state.cachedView.tiles.height,
      Number(state.threshold.value) || 8
    )
    resize(state)
    return
  }
  if (!state.current) return
  const picture = state.editor.image
  stop(state)
  if (!state.cachedView || !state.view)
    state.view = new Viewport(
      state.root.clientWidth,
      state.root.clientHeight,
      state.editor.edit.w / state.editor.edit.h,
      picture.layers || picture.remote ? 0 : Number(preferences.getItem('himotoku:threshold')) || 8
    )
  if (initialProgress) state.view.move(initialProgress * state.view.range)
  const count = state.current.gallery?.names.length ?? 0
  state.status.classList.toggle('scroll-progress', state.view.isScroll)
  syncStatus(state)
  state.next.hidden = state.prev.hidden = state.view.isScroll || count < 2
  state.next.disabled = state.current.position === count - 1
  state.prev.disabled = state.current.position === 0
  state.toolbar.picture(state.current.name, state.view.isScroll)
  resize(state)
}
