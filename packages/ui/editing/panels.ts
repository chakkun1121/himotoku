import { updateArea } from './area'
import { bind } from './actions'
import { save } from './save'
import { finish } from './editing'
import { cancel } from './cancel'
import { pick } from './pick'
import { type EditorSession } from './session'

export function showEditorSave(state: EditorSession, show: boolean) {
  if (!state.before || state.committing || (show && state.mode && !state.selected)) return
  state.el('adjustments-panel').hidden = show
  state.el('saving-panel').hidden = !show
  updateArea(state)
  state.message.textContent = ''
}

export function bindPanels(state: EditorSession) {
  bind(state, 'exportSelection', () => showEditorSave(state, true))
  bind(state, 'saveEdit', () => showEditorSave(state, !!state.el('saving-panel').hidden))
  bind(state, 'backEdit', () => showEditorSave(state, false))
  bind(state, 'all', async () => {
    if (!state.before || !state.backend.saveOnApply) {
      await save(state, state.edit)
      return
    }
    if (state.committing || !state.before) return
    const session = state.before
    state.committing = true
    const controls = ['saveEdit', 'cancelEdit', 'adjustments', 'all', 'scene', 'visible', 'backEdit'].map(
      (name) => state.el(name) as HTMLButtonElement
    )
    for (const button of controls) button.disabled = true
    try {
      if ((await save(state, { ...state.edit })) && state.before === session) {
        finish(state, false)
        state.message.textContent = '保存しました'
      }
    } finally {
      state.committing = false
      for (const button of controls) button.disabled = false
    }
  })
  for (const name of state.panels)
    bind(state, name, () => {
      if (name === 'adjustments' && state.before && !state.el('saving-panel').hidden)
        return showEditorSave(state, false)
      const panel = state.el(name + '-panel')
      const show = panel.hidden
      cancel(state)
      state.closeOthers()
      state.close()
      panel.hidden = !show
      if (name === 'combine') pick(state, false)
    })
  bind(state, 'close-open', state.close)
  for (const key of ['back-open', 'back-remote'])
    bind(state, key, () => {
      state.close()
      state.el('open-panel').hidden = false
    })
}
