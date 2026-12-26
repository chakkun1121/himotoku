import { type Viewport } from '../../core'
import { type Edit, selectedArea } from '../../core/edit'
import { type EditorSession } from './session'

export function frame(state: EditorSession, v: Viewport, area: Edit) {
  return {
    x: v.x + ((area.x - state.edit.x) * v.w) / state.edit.w,
    y: v.y + ((area.y - state.edit.y) * v.h) / state.edit.h,
    w: (area.w * v.w) / state.edit.w,
    h: (area.h * v.h) / state.edit.h
  }
}

export function endResize(state: EditorSession) {
  state.resizing = undefined
  state.canvas.style.cursor = ''
}

export function updateArea(state: EditorSession) {
  state.selected = undefined
  if (state.corners) {
    try {
      state.selected = selectedArea(state.edit, state.corners[0], state.corners[1], state.ratio.value)
    } catch {
      /* An empty drag has no exportable area. */
    }
  }
  const tool = !!state.mode
  state.root.classList.toggle('tool-active', tool)
  ;(state.el('exportSelection') as HTMLButtonElement).disabled = !state.selected
  state.el('cancelEdit').setAttribute('aria-label', tool ? '道具の操作をキャンセル' : 'キャンセル')
  state.el('cut').hidden = !tool || !state.el('saving-panel').hidden
  ;(state.el('cut') as HTMLButtonElement).disabled = state.mode === 'crop' && !state.selected
  state.el('confirmEdit').hidden = !!state.backend.saveOnApply || tool
  ;(state.el('scene') as HTMLButtonElement).disabled = !state.selected
  state.el('scene').hidden = !state.selected
  for (const name of ['crop', 'level', 'measure']) {
    state.el(name).setAttribute('aria-pressed', String(state.mode === name))
    state.el(name + 'Tools').hidden = state.mode !== name
  }
  state.el('seams').hidden = state.mode !== 'seamToggle'
  state.el('seamToggle').setAttribute('aria-pressed', String(state.mode === 'seamToggle'))
}

export function bindArea(state: EditorSession) {
  updateArea(state)
}
