import { stop } from './zoom'
import { drawMotion } from './motion'
import { type ViewerSession } from './session'

export function cancelTap(state: ViewerSession) {
  state.down = state.previousTap = undefined
}

export function bindTouch(state: ViewerSession) {
  state.canvas.onpointerdown = (e) => {
    if (!state.view || e.button !== 0) return
    stop(state)
    state.canvas.setPointerCapture(e.pointerId)
    if (
      (e.pointerType === 'touch' || e.pointerType === 'pen') &&
      e.isPrimary &&
      !state.root.classList.contains('edit-mode')
    ) {
      state.down = { x: e.offsetX, y: e.offsetY, time: e.timeStamp, view: state.view }
    } else cancelTap(state)
    if (e.pointerType === 'touch') {
      state.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
      if (state.touches.size > 1) {
        state.pinching = true
        state.drag = undefined
        state.editor.interruptSelection()
        return
      }
    }
    if (state.drag) return
    if (state.editor.pointer(e)) return
    state.drag = { id: e.pointerId, x: e.offsetX, y: e.offsetY, time: e.timeStamp }
    state.vx = state.vy = 0
  }
  state.canvas.onpointermove = (e) => {
    state.cursor = { x: e.offsetX, y: e.offsetY }
    if (state.down && state.apart(state.down, e) > 10) cancelTap(state)
    const before = state.touches.get(e.pointerId)
    if (before) state.touches.set(e.pointerId, state.cursor)
    if (state.pinching) {
      if (before && state.touches.size === 2) {
        const [a, b] = state.touches.values()
        state.view?.pinch(before, a === state.cursor ? b : a, state.cursor)
        drawMotion(state)
      }
      return
    }
    if (state.editor.pointer(e) || !state.drag) return
    if (state.drag.id !== e.pointerId) return
    const dx = e.offsetX - state.drag.x,
      dy = e.offsetY - state.drag.y
    const dt = Math.max(8, e.timeStamp - state.drag.time)
    state.vx = dx / dt
    state.vy = dy / dt
    state.view?.move(dx, dy)
    state.drag = { id: state.drag.id, ...state.cursor, time: e.timeStamp }
    drawMotion(state)
  }
}
