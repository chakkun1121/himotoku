import { type Point, selection } from '../../core/edit'
import { bind } from './actions'
import { save } from './save'
import { cancel } from './cancel'
import { updateArea } from './area'
import { report } from './measure'
import { detectRuler } from '../ruler'
import { type EditorSession } from './session'

export function point(state: EditorSession, p: Point) {
  const v = state.viewport()!
  return { x: ((p.x - v.x) * state.edit.w) / v.w, y: ((p.y - v.y) * state.edit.h) / v.h }
}

export function startSelection(state: EditorSession, name: string) {
  if (state.mode || !state.before) return
  cancel(state)
  const v = state.viewport()!
  state.checkpoint = {
    image: state.image,
    edit: { ...state.edit },
    zoom: v.zoom,
    offset: v.offset,
    top: v.top,
    calibration: state.calibration.value,
    status: state.el('scaleStatus').textContent
  }
  state.mode = name
  if (name === 'seamToggle') state.seam.start()
  state.root.classList.toggle('selecting', name !== 'seamToggle')
  if (name === 'crop') state.message.textContent = '範囲をドラッグ'
  updateArea(state)
  state.draw()
}

export function bindSelection(state: EditorSession) {
  bind(state, 'visible', async () => {
    const v = state.viewport()!
    await save(state, selection(state.edit, point(state, { x: 0, y: 0 }), point(state, { x: v.width, y: v.height })))
  })
  for (const name of ['crop', 'level', 'seamToggle']) bind(state, name, () => startSelection(state, name))
  bind(state, 'measure', async () => {
    startSelection(state, 'measure')
    if (state.mode !== 'measure') return
    state.message.textContent = ''
    report(state)
    if (state.calibration.value) return
    const request = ++state.scan
    state.el('scaleStatus').textContent = '目盛りを検索中'
    const pitch = await detectRuler(state.image).catch(() => undefined)
    if (request !== state.scan) return
    if (pitch) state.calibration.value = (pitch * 10).toFixed(2)
    state.el('scaleStatus').textContent = pitch ? '推定・一目盛り１㎜と仮定' : '目盛り未検出・手動設定'
    report(state)
  })
}
