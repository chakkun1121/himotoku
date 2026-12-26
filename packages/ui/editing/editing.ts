import { setEditing, bind } from './actions'
import { cancel, rollbackTool } from './cancel'
import { sync } from './load'
import { showEditorSave } from './panels'
import { type EditorSession } from './session'

export function finish(state: EditorSession, restore: boolean) {
  const old = state.before
  if (!old) return
  state.before = undefined
  state.version++
  cancel(state)
  state.close()
  setEditing(state, false)
  if (restore) {
    state.image = old.image
    state.edit = old.edit
    sync(state)
    state.reset()
    const v = state.viewport()!
    v.zoom = old.zoom
    v.offset = old.offset
    v.top = old.top
    v.move(0)
  }
  state.draw()
}

export function discard(state: EditorSession) {
  if (!state.committing) finish(state, true)
}

export function bindEditing(state: EditorSession) {
  setEditing(state, false)
  bind(state, 'editing', () => {
    const v = state.viewport()
    if (!v || state.before) return
    state.closeOthers()
    cancel(state)
    state.before = { image: state.image, edit: { ...state.edit }, zoom: v.zoom, offset: v.offset, top: v.top }
    setEditing(state, true)
    state.el('adjustments-panel').hidden = false
    state.draw()
  })
  bind(state, 'cancelEdit', () => {
    if (!state.mode) return discard(state)
    if (!state.el('saving-panel').hidden) showEditorSave(state, false)
    rollbackTool(state)
  })
  bind(state, 'confirmEdit', () => finish(state, false))
}
