import { sync } from './load'
import { updateArea } from './area'
import { bind } from './actions'
import { resetDetection } from './cancel'
import { type EditorSession } from './session'

export function adjustDetected(state: EditorSession, value: number) {
  if (!state.priorEdit || !Number.isFinite(value)) return
  state.edit.angle = Math.max(-45, Math.min(45, Math.round(value * 100) / 100))
  state.input('cropDegrees').value = String(state.edit.angle)
  state.input('cropAngle').value = String(state.edit.angle)
  sync(state)
  updateArea(state)
  state.draw()
}

export function bindTrim(state: EditorSession) {
  state.input('cropAngle').oninput = () => adjustDetected(state, Number(state.input('cropAngle').value))
  state.input('cropDegrees').onchange = () => adjustDetected(state, Number(state.input('cropDegrees').value))
  bind(state, 'cropReset', () => {
    resetDetection(state)
    state.corners = undefined
    updateArea(state)
    state.draw()
  })
  bind(state, 'trim', async () => {
    const request = ++state.scan
    const button = state.el('trim') as HTMLButtonElement
    button.disabled = true
    state.message.textContent = '背景を検出中'
    try {
      const rect = await state.backend.trim!(state.image)
      if (request !== state.scan || state.mode !== 'crop') return
      // Restore free selection: a previous social preset must not cut the detected work.
      const originalFrame = state.priorEdit ?? state.edit
      if (originalFrame.x === 0 && originalFrame.w === state.image.naturalWidth) {
        const x = Math.min(0, rect.x)
        state.edit = { ...originalFrame, x, w: Math.max(state.image.naturalWidth, rect.x + rect.w) - x }
      }
      const a = { x: Math.max(0, rect.x - state.edit.x), y: Math.max(0, rect.y - state.edit.y) }
      const b = {
        x: Math.min(state.edit.w, rect.x + rect.w - state.edit.x),
        y: Math.min(state.edit.h, rect.y + rect.h - state.edit.y)
      }
      if (b.x <= a.x || b.y <= a.y) throw new Error('範囲を検出できませんでした')
      state.priorEdit = { ...originalFrame }
      state.ratio.value = ''
      state.ratio.querySelector('b')!.textContent = '自由'
      state.corners = [a, b]
      state.el('detected').hidden = false
      state.message.textContent = ''
      adjustDetected(state, rect.angle)
    } catch (error) {
      if (request === state.scan) throw error
    } finally {
      button.disabled = false
    }
  })
}
