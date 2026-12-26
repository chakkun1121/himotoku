import { stop, reset } from './zoom'
import { zoom, fit } from './commands'
import { draw } from './drawing'
import { step } from './gallery'
import { drawMotion } from './motion'
import { type ViewerSession } from './session'

export function navigationKey(state: ViewerSession, e: KeyboardEvent, key: string) {
  if (!state.view) return
  switch (key) {
    case 'ArrowLeft':
    case ' ':
      e.preventDefault()
      step(state, 1)
      return
    case 'ArrowRight':
      e.preventDefault()
      step(state, -1)
      return
    case 'ArrowUp':
    case 'ArrowDown':
      state.view.move(0, state.view.height * (key === 'ArrowUp' ? 0.1 : -0.1))
      break
    case 'Shift+ArrowLeft':
    case 'Shift+ArrowRight':
      state.view.move(state.view.width * (key === 'Shift+ArrowLeft' ? 0.1 : -0.1))
      break
    case 'End':
      if (!state.view.isScroll) return
      state.view.offset = state.view.range
      break
    case '+':
    case '=':
      zoom(state, 1.25)
      break
    case '-':
      zoom(state, 0.8)
      break
    case '0':
      fit(state)
      break
    case 'Home':
      reset(state)
      break
    default:
      return
  }
  stop(state)
  e.preventDefault()
  if (e.repeat) drawMotion(state)
  else draw(state)
}
