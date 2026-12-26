import { endResize, updateArea } from './area'
import { showEditorSave } from './panels'
import { resetDetection, rollbackTool } from './cancel'
import { report } from './measure'
import { discard } from './editing'
import { type EditorSession } from './session'

export function interruptSelection(state: EditorSession) {
  state.seam.stop()
  state.exclude.stop()
  if (state.mode === 'measure') return
  endResize(state)
  if (state.mode === 'level') state.last = undefined
  else state.first = state.last = undefined
  state.draw()
}

export function escape(state: EditorSession) {
  if (!state.before) return false
  if (state.committing) return true
  if (!state.el('saving-panel').hidden) showEditorSave(state, false)
  else if (state.first || state.corners || state.measured) {
    endResize(state)
    resetDetection(state)
    state.first = state.last = state.measured = state.corners = undefined
    updateArea(state)
    if (state.mode === 'measure') report(state)
    state.message.textContent = ''
  } else if (state.mode) rollbackTool(state)
  else discard(state)
  state.draw()
  return true
}
