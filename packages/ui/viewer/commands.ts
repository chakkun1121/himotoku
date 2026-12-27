import {preferences} from '../preferences'
import { stop } from './zoom'
import { closeOptions } from './settings'
import { draw } from './drawing'
import { open } from './open'
import { type ViewerSession } from './session'

export function fit(state: ViewerSession) {
  stop(state)
  state.view?.fit()
  if (!state.root.classList.contains('edit-mode')) closeOptions(state)
  draw(state)
}

export async function openHelp(state: ViewerSession) {
  try {
    if (state.backend.openHelp) await state.backend.openHelp()
    else window.open('/help/', '_blank', 'noopener')
  } catch {
    state.message.textContent = 'ブラウザーで himotoku.chakkun1121.com/help/ を開いてください'
  }
}

export function zoom(state: ViewerSession, factor: number) {
  if (!state.view) return
  state.view.scale(factor, state.cursor?.x ?? state.view.width / 2, state.cursor?.y ?? state.view.height / 2)
}

export function bindCommands(state: ViewerSession) {
  if(preferences.desktop && preferences.getItem('night')==='1'){
    state.root.classList.add('night')
    state.toolbar.theme(true)
  }
  state.get('.theme').onclick = () => {
    const night=state.root.classList.toggle('night')
    state.toolbar.theme(night)
    if(preferences.desktop)preferences.setItem('night',night?'1':'0')
  }
  state.get('.help').onclick = openHelp.bind(null, state)
  state.root.ondragover = (e) => e.preventDefault()
  state.root.ondrop = (e) => {
    e.preventDefault()
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (files.length) void open(state, () => state.backend.open(files))
  }
}
