import { bindArea } from './editing/area'
import { bindMeasure } from './editing/measure'
import { bindEditing } from './editing/editing'
import { bindPanels } from './editing/panels'
import { bindCombine } from './editing/combine'
import { bindAlignment } from './editing/alignment'
import { bindRotation } from './editing/rotation'
import { bindTrim } from './editing/trim'
import { bindAvailability } from './editing/availability'
import { bindOutput } from './editing/output'
import { bindFormat } from './editing/format'
import { bindSelection } from './editing/selection'
import { rollbackTool } from './editing/cancel'
import { escape, interruptSelection } from './editing/escape'
import { load } from './editing/load'
import { pointer } from './editing/pointer'
import { paint } from './editing/paint'
import { createSession } from './editing/session'
import { type BackendAdapter, type Viewport, type OpenedImage } from '../core'

export function createEditor(
  root: HTMLElement,
  backend: BackendAdapter,
  draw: () => void,
  reset: () => void,
  viewport: () => Viewport | undefined,
  closeOthers: () => void,
  open: (load: (signal: AbortSignal) => Promise<OpenedImage>) => Promise<void>
) {
  const state = createSession(root, backend, draw, reset, viewport, closeOthers, open)
  bindArea(state)
  bindMeasure(state)
  bindEditing(state)
  bindPanels(state)
  bindCombine(state)
  bindAlignment(state)
  bindRotation(state)
  bindTrim(state)
  bindAvailability(state)
  bindOutput(state)
  bindFormat(state)
  bindSelection(state)
  return {
    close() {
      state.printing.close()
      state.close()
      if (state.mode) rollbackTool(state)
    },
    seamKey: (key: string) => state.mode === 'seamToggle' && state.seam.key(key),
    escape: escape.bind(null, state),
    load: load.bind(null, state),
    pointer: pointer.bind(null, state),
    paint: paint.bind(null, state),
    interruptSelection: interruptSelection.bind(null, state),
    get image() {
      return state.image
    },
    get edit() {
      return state.edit
    }
  }
}
