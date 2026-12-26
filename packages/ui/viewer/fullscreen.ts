import { resize } from './drawing'
import { closeOptions } from './settings'
import { syncStatus } from './status'
import { type ViewerSession } from './session'

export function setTools(state: ViewerSession, visible: boolean) {
  if (state.nav.hidden === !visible) return
  state.nav.hidden = !visible
  state.get('.tools').classList.toggle('collapsed', !visible)
  state.toggle.setAttribute('aria-expanded', String(visible))
  state.toggle.setAttribute('aria-label', visible ? '道具を隠す' : '道具を表示')
  resize(state)
  if (!visible) {
    closeOptions(state)
  }
}

export function syncFullscreen(state: ViewerSession, active: boolean) {
  if (active === state.fullscreen || state.signal.aborted) return
  state.fullscreen = active
  state.closeMenu()
  state.root.classList.toggle('immersive', active)
  state.get('.tools').hidden = active
  syncStatus(state)
  state.root.classList.toggle(
    'touch-fullscreen',
    active && !state.backend.windowControls && navigator.maxTouchPoints > 0
  )
  state.toolbar.fullscreen(active)
  if (active) state.previousTools = !state.nav.hidden
  setTools(state, active ? false : state.previousTools)
  resize(state)
}

export async function switchFullscreen(state: ViewerSession) {
  const active = !state.fullscreen
  try {
    if (state.backend.windowControls) await state.backend.windowControls.setFullscreen(active)
    else if (state.backend.setFullscreen) await state.backend.setFullscreen(active)
    else if (active) await state.root.requestFullscreen()
    else await document.exitFullscreen()
    syncFullscreen(state, active)
  } catch {
    state.message.textContent = '全画面表示を切り替えられませんでした'
  }
}

export function bindFullscreen(state: ViewerSession) {
  state.toggle.onclick = () => setTools(state, state.toggle.getAttribute('aria-expanded') !== 'true')
  state.get('.fullscreen').onclick = switchFullscreen.bind(null, state)
  if (state.backend.windowControls) {
    const win = state.backend.windowControls
    window.addEventListener(
      'resize',
      () => {
        void win.isFullscreen().then(syncFullscreen.bind(null, state)).catch(console.error)
      },
      { signal: state.signal }
    )
  } else {
    document.addEventListener('fullscreenchange', () => syncFullscreen(state, !!document.fullscreenElement), {
      signal: state.signal
    })
    window.addEventListener('himotoku-exit-fullscreen', () => syncFullscreen(state, false), { signal: state.signal })
  }
}
