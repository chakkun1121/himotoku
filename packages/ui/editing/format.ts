import { bind } from './actions'
import { type EditorSession } from './session'

export function syncQuality(state: EditorSession) {
  const value = state.input('quality').value + '%'
  state.el('quality-value').textContent = value
  state.input('quality').setAttribute('aria-valuetext', value)
}

export function syncFormat(state: EditorSession) {
  state.el('jp2Mode').hidden = !state.hasCompressionMode()
  state.el('jp2Mode').querySelector('span')!.textContent = state.reversible ? '可逆' : '非可逆'
  state.el('quality-control').hidden =
    state.format !== 'jpg' && state.format !== 'webp' && (!state.hasCompressionMode() || state.reversible)
  state.el('format').querySelector('span')!.textContent =
    state.format === 'btf' ? 'BigTIFF' : state.format.toUpperCase()
  syncQuality(state)
}

export function bindFormat(state: EditorSession) {
  bind(state, 'jp2Mode', () => {
    state.reversible = !state.reversible
    syncFormat(state)
  })
  state.input('quality').oninput = syncQuality.bind(null, state)
  syncFormat(state)
  bind(state, 'format', () =>
    state.pickFormat(state.format, !!(state.image.source || state.image.layers?.[0].image.source))
  )
}
