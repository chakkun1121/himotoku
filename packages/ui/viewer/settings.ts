import {preferences} from '../preferences'
import { clearTiles } from '../preview-cache'
import { setPreferredApp, prefersApp } from '../app-dialog'
import { stop, reset } from './zoom'
import { type ViewerSession } from './session'

export function settingsPage(state: ViewerSession, show: boolean) {
  if (show === !state.options.hidden) return
  stop(state)
  state.editor.close()
  state.message.textContent = ''
  state.options.hidden = !show
  state.root.classList.toggle('settings-page', show)
  state.settings.setAttribute('aria-expanded', String(show))
  state.backend.settingsPage?.(show)
  if (show) {
    if (state.preferApp && state.editionLink) state.preferApp.checked = prefersApp(state.editionLink)
    state.threshold.value = preferences.getItem('himotoku:threshold') || '8'
    state.get('.settings-body').scrollLeft = 0
    state.back.focus({ preventScroll: true })
  } else state.settings.focus({ preventScroll: true })
}

export function closeOptions(state: ViewerSession) {
  state.editor.close()
  if (state.options.hidden) return
  settingsPage(state, false)
  if (state.backend.browserHistory && history.state?.himotokuSettings) history.back()
}

export function bindSettings(state: ViewerSession) {
  state.clear.onclick = async () => {
    state.clear.disabled = true
    const note = state.get('.cache-status')
    note.textContent = '消去中'
    try {
      await Promise.all([clearTiles(), state.backend.clearImageCache?.()])
      note.textContent = '消去しました。履歴とサムネイルは残ります。'
    } catch {
      note.textContent = '一部のキャッシュを消去できませんでした。'
    } finally {
      state.clear.disabled = false
    }
  }
  const { preferApp, editionLink } = state
  if (preferApp && editionLink) preferApp.onchange = () => setPreferredApp(editionLink, preferApp.checked)
  state.back.onclick = closeOptions.bind(null, state)
  state.settings.onclick = () => {
    if (state.backend.browserHistory) history.pushState({ himotokuSettings: true }, '', '#settings')
    settingsPage(state, true)
  }
  window.addEventListener('himotoku-close-settings', closeOptions.bind(null, state), { signal: state.signal })
  if (state.backend.browserHistory) {
    window.addEventListener('popstate', () => settingsPage(state, !!history.state?.himotokuSettings), {
      signal: state.signal
    })
    if (history.state?.himotokuSettings) settingsPage(state, true)
  }
  state.get('.settings-body').onwheel = (e) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    e.preventDefault()
    state.get('.settings-body').scrollLeft -= e.deltaY * (e.deltaMode === 1 ? 16 : 1)
  }
  state.get('.apply').onclick = () => {
    const value = Number(state.threshold.value)
    if (!Number.isFinite(value) || value <= 0) {
      state.message.textContent = '正の数を入力してください'
      return
    }
    const changeMode =
      state.view &&
      !state.editor.image.layers &&
      !state.editor.image.remote &&
      state.view.isScroll !== state.view.aspect >= value
    preferences.setItem('himotoku:threshold', String(value))
    state.message.textContent = ''
    if (changeMode) reset(state)
    closeOptions(state)
  }
  for (const panel of state.root.querySelectorAll<HTMLElement>('.drawer'))
    panel.onwheel = (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        panel.scrollWidth <= panel.clientWidth ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY)
      )
        return
      e.preventDefault()
      panel.scrollLeft -= e.deltaY * (e.deltaMode === 1 ? 16 : 1)
    }
}
