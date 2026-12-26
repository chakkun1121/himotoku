import { cancelTap } from './touch'
import { tapZoom } from './zoom'
import { draw } from './drawing'
import { inertia } from '../../core'
import { drawMotion } from './motion'
import { type ViewerSession } from './session'

export function endPinch(state: ViewerSession, e: PointerEvent) {
  if (!state.touches.delete(e.pointerId) || !state.pinching) return false
  if (!state.touches.size) state.pinching = false
  return true
}

export function bindRelease(state: ViewerSession) {
  state.canvas.onpointercancel = (e) => {
    cancelTap(state)
    if (!endPinch(state, e)) state.editor.pointer(e)
    state.drag = undefined
  }
  state.canvas.onpointerup = (e) => {
    if (endPinch(state, e)) return
    if (state.editor.pointer(e)) {
      if (state.drag?.id === e.pointerId) state.drag = undefined
      return
    }
    if (state.drag?.id !== e.pointerId) return
    if (
      state.down &&
      state.down.view === state.view &&
      e.timeStamp - state.down.time < 300 &&
      state.apart(state.down, e) <= 10
    ) {
      const first = state.previousTap
      state.previousTap = { ...state.down, time: e.timeStamp }
      state.down = undefined
      state.drag = undefined
      if (first && first.view === state.view && e.timeStamp - first.time <= 350 && state.apart(first, e) <= 32) {
        cancelTap(state)
        tapZoom(state, e.offsetX, e.offsetY)
      }
      return
    }
    cancelTap(state)
    if (e.pointerType === 'mouse' && state.view && !state.view.isScroll) {
      // A quick drag can end before the final pointermove reaches the WebView.
      state.view.move(e.offsetX - state.drag.x, e.offsetY - state.drag.y)
      state.drag = undefined
      draw(state)
      return
    }
    let last = state.drag.time
    state.drag = undefined
    if (e.timeStamp - last > 80 || Math.hypot(state.vx, state.vy) < 0.02) return
    function frame(now: number) {
      const dt = Math.max(0, now - last)
      last = now
      const x = inertia(state.vx, dt),
        y = inertia(state.vy, dt)
      if (!state.view || document.hidden) return
      const { offset, top } = state.view
      state.view.move(x.distance, y.distance)
      // An axis that has reached its end cannot contribute more motion.
      state.vx = offset === state.view.offset && dt > 0 ? 0 : x.speed
      state.vy = top === state.view.top && dt > 0 ? 0 : y.speed
      if (offset !== state.view.offset || top !== state.view.top) drawMotion(state)
      if (Math.hypot(state.vx, state.vy) > 0.02) state.animation = requestAnimationFrame(frame)
    }
    state.animation = requestAnimationFrame(frame)
  }
}
