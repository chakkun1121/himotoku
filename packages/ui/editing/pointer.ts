import { picking } from './pick'
import { point } from './selection'
import { interruptSelection } from './escape'
import { report } from './measure'
import { handleAt, handleCursor, resizeArea } from '../crop-frame'
import { frame, endResize, updateArea } from './area'
import { rotate } from './rotation'
import { level } from '../../core/edit'
import { type EditorSession } from './session'

export function pointer(state: EditorSession, e: PointerEvent) {
  if (picking(state) && state.image.layers)
    return state.exclude.pointer(e, point(state, { x: e.offsetX, y: e.offsetY }), state.image, state.edit)
  if (!state.mode || !state.el('saving-panel').hidden) return false
  if (state.mode === 'seamToggle') return state.seam.pointer(e)
  const p = { x: e.offsetX, y: e.offsetY }
  if (e.type === 'pointercancel') {
    interruptSelection(state)
    return true
  }
  if (state.mode === 'measure') {
    if (e.type === 'pointerup') {
      const q = point(state, p)
      if (q.x < 0 || q.y < 0 || q.x > state.edit.w || q.y > state.edit.h) return true
      if (!state.first || state.measured) {
        state.first = q
        state.last = state.measured = undefined
      } else {
        state.last = q
        state.measured = [state.first, q]
      }
      report(state)
    } else if (state.first && !state.measured && e.type === 'pointermove') state.last = point(state, p)
  } else if (state.mode === 'crop') {
    if (!state.first) {
      const handle =
        state.selected &&
        handleAt(frame(state, state.viewport()!, state.selected), p, e.pointerType === 'touch' ? 22 : 10)
      state.canvas.style.cursor = handleCursor(handle)
      if (e.type !== 'pointerdown') return true
      state.scan++
      state.first = point(state, p)
      if (handle && state.selected) state.resizing = { handle, start: state.selected }
      else state.corners = undefined
      state.message.textContent = ''
    } else if (e.type === 'pointermove' || e.type === 'pointerup') {
      const q = point(state, p)
      state.corners = state.resizing
        ? resizeArea(
            state.edit,
            state.resizing.start,
            state.resizing.handle,
            { x: q.x - state.first.x, y: q.y - state.first.y },
            state.ratio.value
          )
        : [state.first, q]
      if (e.type === 'pointerup') {
        state.first = undefined
        endResize(state)
      }
    }
    updateArea(state)
    if (e.type === 'pointerup' && !state.selected) state.message.textContent = '選択範囲を広げてください'
  } else if (e.type === 'pointerup') {
    const q = point(state, p)
    if (state.first) {
      try {
        rotate(state, state.edit.angle + level(state.first, q))
      } catch (e) {
        state.message.textContent = String(e)
      }
    } else state.first = q
  } else if (state.first && e.type === 'pointermove') state.last = point(state, p)
  state.draw()
  return true
}
