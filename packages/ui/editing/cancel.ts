import { sync } from './load'
import { endResize, updateArea } from './area'
import { type EditorSession } from './session'

export function resetDetection(state: EditorSession) {
  if (state.priorEdit) {
    state.edit = state.priorEdit
    sync(state)
  }
  state.priorEdit = undefined
  state.el('detected').hidden = true
}

export function rollbackTool(state: EditorSession) {
  const old = state.checkpoint
  cancel(state)
  if (!old) return
  state.image = old.image
  state.edit = old.edit
  state.calibration.value = old.calibration
  state.el('scaleStatus').textContent = old.status
  sync(state)
  const v = state.viewport()!
  Object.assign(v, { aspect: state.edit.w / state.edit.h, zoom: old.zoom, offset: old.offset, top: old.top })
  state.draw()
}

export function cancel(state: EditorSession) {
  state.checkpoint = undefined
  state.seam.stop()
  state.exclude.stop()
  if (state.message.textContent === '背景を検出中') state.message.textContent = ''
  resetDetection(state)
  endResize(state)
  state.scan++
  state.measured = undefined
  state.grid = false
  state.el('grid').setAttribute('aria-pressed', 'false')
  state.mode = ''
  state.corners = undefined
  updateArea(state)
  state.first = state.last = undefined
  state.message.textContent = ''
  state.root.classList.remove('selecting')
}
