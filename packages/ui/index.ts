import './viewer.css'
import { bindStatus } from './viewer/status'
import { bindPreview } from './viewer/preview'
import { bindStatusInfo } from './viewer/statusInfo'
import { bindMemory } from './viewer/memory'
import { bindDrawing } from './viewer/drawing'
import { bindSettings } from './viewer/settings'
import { bindFullscreen } from './viewer/fullscreen'
import { bindGallery } from './viewer/gallery'
import { bindCommands } from './viewer/commands'
import { bindWheel } from './viewer/wheel'
import { bindKeys } from './viewer/keys'
import { bindTouch } from './viewer/touch'
import { bindRelease } from './viewer/release'
import { stop } from './viewer/zoom'
import { renderShell } from './viewer/shell'
import { createSession } from './viewer/session'
import { type BackendAdapter } from '../core'

export function mount(root: HTMLElement, backend: BackendAdapter, onOpen?: (name: string) => void) {
  renderShell(root, backend)
  const state = createSession(root, backend, onOpen)
  bindStatus(state)
  bindPreview(state)
  bindStatusInfo(state)
  bindMemory(state)
  bindDrawing(state)
  bindSettings(state)
  bindFullscreen(state)
  bindGallery(state)
  bindCommands(state)
  bindWheel(state)
  bindKeys(state)
  bindTouch(state)
  bindRelease(state)
  return () => {
    state.current?.image.dispose?.()
    state.opening?.abort()
    state.navigatorUI.dispose()
    state.painter.dispose()
    state.events.abort()
    void state.unlisten?.then((dispose) => dispose())
    clearTimeout(state.motionTimer)
    cancelAnimationFrame(state.motionFrame)
    state.observer.disconnect()
    stop(state)
    state.root.ondrop = state.root.ondragover = null
    state.root.replaceChildren()
    state.root.classList.remove('himotoku', 'reading', 'night')
  }
}
