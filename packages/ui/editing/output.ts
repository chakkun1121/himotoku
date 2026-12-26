import { bind } from './actions'
import { crop } from './rotation'
import { cancel } from './cancel'
import { save } from './save'
import { showEditorSave } from './panels'
import { startSelection } from './selection'
import { updateArea } from './area'
import { openIIIF } from '../iiif'
import { ndlExample } from '../../core/iiif'
import { fullPNG } from '../render'
import { original } from '../../core/edit'
import { type EditorSession } from './session'

export function bindOutput(state: EditorSession) {
  bind(state, 'cut', () => {
    if (state.mode === 'crop' && state.selected) crop(state, state.selected)
    else if (state.mode === 'level' || state.mode === 'seamToggle' || state.mode === 'measure') {
      cancel(state)
      state.draw()
    }
  })
  bind(state, 'scene', async () => {
    if (!state.selected) return
    if (await save(state, state.selected)) {
      showEditorSave(state, false)
      state.message.textContent = '保存しました'
    }
  })
  state.ratio.onchange = () => {
    if (state.mode !== 'crop') startSelection(state, 'crop')
    else {
      updateArea(state)
      state.draw()
    }
  }
  state.el('full').hidden = true
  bind(state, 'ndl-example', () => state.open((signal) => openIIIF(ndlExample, signal)))
  bind(state, 'connect', () => state.open((signal) => openIIIF(state.input('address').value.trim(), signal)))
  bind(state, 'full', async () => {
    state.close()
    const done = await state.backend.download('png', fullPNG(state.image, original(state.image), state.progress))
    state.progress(done ? '保存しました' : '')
  })
  state.printing.addEventListener('close', () => {
    if (state.printing.returnValue === 'saved') state.progress('保存しました')
  })
  bind(state, 'printing', async () => {
    cancel(state)
    state.closeOthers()
    state.close()
    const { showPrint } = await import('../print/dialog')
    showPrint(state.printing, state.image, state.edit, state.backend)
  })
}
