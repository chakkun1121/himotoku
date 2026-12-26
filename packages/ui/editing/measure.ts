import { bind } from './actions'
import { type EditorSession } from './session'

export function length(state: EditorSession) {
  if (!state.measured) return 0
  const [a, b] = state.measured
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function report(state: EditorSession) {
  const px = length(state),
    unit = Number(state.calibration.value)
  state.el('lengthResult').textContent = !px
    ? '二点を選択'
    : (unit > 0 && Number.isFinite(unit) ? '約' + (px / unit).toFixed(2) + '㎝　' : '') + px.toFixed(1) + 'px'
  ;(state.el('useScale') as HTMLButtonElement).disabled = !px
}

export function manual(state: EditorSession) {
  state.scan++
  state.el('scaleStatus').textContent = '手動設定'
  report(state)
}

export function bindMeasure(state: EditorSession) {
  state.calibration.oninput = manual.bind(null, state)
  bind(state, 'useScale', () => {
    state.calibration.value = length(state).toFixed(3)
    manual(state)
    state.measured = undefined
    state.first = state.last = undefined
    report(state)
    state.draw()
  })
}
