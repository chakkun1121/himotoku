import { sync } from './load'
import { bind } from './actions'
import { cancel } from './cancel'
import { original, type Edit } from '../../core/edit'
import { type EditorSession } from './session'

export function read(state: EditorSession, name: string) {
  const result = Number(state.input(name).value)
  if (!Number.isFinite(result)) throw new Error('数値を入力してください')
  return result
}

export function rotate(state: EditorSession, value: number) {
  state.first = state.last = undefined
  state.edit.angle = Math.round(value * 100) / 100
  sync(state)
  state.draw()
}

export function crop(state: EditorSession, value: Edit) {
  cancel(state)
  state.edit = value
  sync(state)
  state.reset()
}

export function bindRotation(state: EditorSession) {
  state.input('degrees').onchange = () => {
    try {
      rotate(state, read(state, 'degrees'))
    } catch (e) {
      state.message.textContent = String(e)
    }
  }
  state.input('angle').oninput = () => rotate(state, read(state, 'angle'))
  bind(state, 'grid', () => {
    state.grid = !state.grid
    state.el('grid').setAttribute('aria-pressed', String(state.grid))
    state.draw()
  })
  bind(state, 'undo', () => {
    cancel(state)
    state.edit = original(state.image)
    state.grid = false
    sync(state)
    state.reset()
  })
}
