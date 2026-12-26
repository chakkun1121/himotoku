import { stop } from './zoom'
import { type ViewerSession } from './session'

export function bindStatusInfo(state: ViewerSession) {
  state.credit.onclick = state.infoButton.onclick = () => {
    if (!state.current) return
    stop(state)
    state.details.show(state.current, state.editor.image)
  }
}
