import { type Raster } from '../../core/raster'
import { cancel } from './cancel'
import { original } from '../../core/edit'
import { setEditing } from './actions'
import { syncFormat } from './format'
import { type OpenedImage } from '../../core'
import { type EditorSession } from './session'

export function sync(state: EditorSession) {
  state.el('seamToggle').hidden = !state.backend.join || !state.image.seams?.length || !!state.image.remote
  state.el('undo').hidden =
    !state.edit.angle &&
    !state.edit.x &&
    !state.edit.y &&
    state.edit.w === state.image.naturalWidth &&
    state.edit.h === state.image.naturalHeight
  state.input('degrees').value = String(+state.edit.angle.toFixed(2))
  state.input('angle').value = String(state.edit.angle)
}

export function setImage(state: EditorSession, value: Raster) {
  state.version++
  state.before = undefined
  state.calibration.value = ''
  state.image = value
  cancel(state)
  state.edit = original(state.image)
  setEditing(state, false)
  sync(state)
  state.el('combine').hidden = state.backend.join
    ? !state.opened.gallery || state.opened.gallery.names.length < 2 || !state.opened.image.source
    : !!state.image.remote
  state.el('trim').hidden = state.backend.trim
    ? !(state.image.source || state.image.layers?.[0].image.source)
    : !!state.image.remote
  state.el('full').hidden = !state.image.remote
  state.el('saving').hidden = false
  if (
    !state.image.source &&
    !state.image.layers?.[0].image.source &&
    (state.format === 'tiff' || state.format === 'btf')
  ) {
    state.format = 'png'
    syncFormat(state)
  }
  state.el('separate').hidden = !state.image.layers
  state.close()
}

export function load(state: EditorSession, value: OpenedImage) {
  state.running?.abort()
  state.running = undefined
  state.printing.close()
  state.dialog.close()
  state.opened = value
  state.order = value.gallery?.order ?? []
  setImage(state, value.image)
}
