import { type EditorSession } from './session'

export function picking(state: EditorSession) {
  return !state.el('combine-panel').hidden && !state.el('excludeTools').hidden
}

export function pick(state: EditorSession, active: boolean) {
  state.el('excludeTools').hidden = !active
  state.el('combine-panel').classList.toggle('picking', active)
  if (active) state.exclude.start(state.opened.gallery!.names, state.order)
  state.el('exclude').hidden = state.order.length < 2
  state.el('align').hidden = state.order.length < 2
  state.el('separate').hidden = !state.image?.layers && state.order.length === state.opened.gallery?.order.length
  state.el('separate').querySelector('span')!.textContent = state.image?.layers ? '解除' : '全て戻す'
  state.draw()
}
