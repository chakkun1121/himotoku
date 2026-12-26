import { type EditorSession } from './session'

export function setEditing(state: EditorSession, active: boolean) {
  state.root.classList.toggle('edit-mode', active)
  state.el('editing').setAttribute('aria-pressed', String(active))
  state.el('backEdit').hidden = !active
}

export function bind(state: EditorSession, name: string, run: () => void | Promise<void>) {
  state.el(name).onclick = async () => {
    state.message.textContent = ''
    try {
      await run()
    } catch (e) {
      state.message.textContent = String(e)
    }
  }
}
