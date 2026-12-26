import { recent } from '../recent'
import { closeOptions } from './settings'
import { createEditor } from '../editor'
import { reset, stop } from './zoom'
import { navigation } from '../navigation'
import type { ViewerSession } from './session'
import { draw, resize } from './drawing'
import { open } from './open'

export function setupRecents(state: ViewerSession) {
  return recent(
    state.root,
    state.backend,
    open.bind(null, state),
    closeOptions.bind(null, state),
    state.signal,
    () => {
      const ready = state.current?.image.remote ? state.painter.remote.ready : state.painter.ready
      return ready ? state.view : undefined
    },
    (low) => {
      if (state.current?.image.digest !== low.digest) return low.close()
      state.painter.setPreview(low)
      draw(state)
    }
  )
}

export function setupEditor(state: ViewerSession) {
  return createEditor(
    state.root,
    state.backend,
    () => {
      state.navigatorUI.invalidate()
      draw(state)
    },
    reset.bind(null, state),
    () => state.view,
    () => {
      stop(state)
      closeOptions(state)
    },
    open.bind(null, state)
  )
}

export function setupNavigation(state: ViewerSession) {
  return navigation(
    state.root,
    draw.bind(null, state),
    resize.bind(null, state),
    stop.bind(null, state),
    (context, v, p) => state.editor.paint(context, v, p, true)
  )
}
