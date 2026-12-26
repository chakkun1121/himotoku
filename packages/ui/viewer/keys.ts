import { navigationKey } from './navigation-keys'
import { shortcutKey } from '../shortcuts'
import { stop } from './zoom'
import { openHelp } from './commands'
import { closeOptions } from './settings'
import { switchFullscreen, setTools } from './fullscreen'
import { draw } from './drawing'
import { type ViewerSession } from './session'

export function bindKeys(state: ViewerSession) {
  state.get('.shortcuts').onclick = state.showKeys
  window.addEventListener(
    'keydown',
    (e) => {
      if (state.root.querySelector('dialog[open]')) return
      const key = shortcutKey(e)
      if (!key) return
      const once = (action: () => void) => {
        e.preventDefault()
        if (!e.repeat) {
          stop(state)
          action()
        }
      }
      const click = (name: string) => state.get('.' + name).click()
      if (key === 'F1') return once(openHelp.bind(null, state))
      if (key === '?' || key === 'Ctrl+/') return once(state.showKeys)
      if (state.cachedView && key === 'Ctrl+,') {
        e.preventDefault()
        return
      }
      if (!state.options.hidden) {
        if (key === 'Escape' || key === 'Ctrl+,') once(closeOptions.bind(null, state))
        return
      }
      const editing = state.root.classList.contains('edit-mode')
      if (
        !state.fullscreen &&
        state.root.classList.contains('tool-active') &&
        (key === 'F11' || key === 'f' || key === 'n')
      ) {
        e.preventDefault()
        return
      }
      if (key === 'F11' || key === 'f' || (state.fullscreen && key === 'Escape'))
        return once(switchFullscreen.bind(null, state))
      if (key === 'Escape')
        return once(() => {
          if (editing) {
            state.editor.escape()
            return
          }
          closeOptions(state)
          state.message.textContent = ''
          setTools(state, true)
          draw(state)
        })
      if (key === 'n') return once(() => click('theme'))
      if (key === 't' && !state.fullscreen && !editing) return once(() => state.toggle.click())
      if (key === 'Ctrl+o' || key === 'Ctrl+p' || key === 'Ctrl+s' || key === 'Ctrl+,') e.preventDefault()
      if (!editing) {
        if (key === 'Ctrl+o') return once(() => click('local-file'))
        if (key === 'o') return once(() => click('open'))
        if (key === 'h') return once(() => click('history'))
        if (key === 'Ctrl+,') return once(() => state.settings.click())
      }
      if (!state.view) return
      if (state.cachedView && ['Ctrl+s', 'Ctrl+p', 'i', 'e'].includes(key)) return
      if (key === 'Ctrl+s')
        return once(() => {
          if (state.get('.saving-panel').hidden)
            click(state.root.classList.contains('tool-active') ? 'exportSelection' : editing ? 'saveEdit' : 'saving')
        })
      if (!editing) {
        if (key === 'Ctrl+p') return once(() => click('printing'))
        if (key === 'i') return once(() => state.infoButton.click())
        if (key === 'e')
          return once(() => {
            if (!state.fullscreen) setTools(state, true)
            click('editing')
          })
      } else if (!state.get('.adjustments-panel').hidden) {
        if (state.editor.seamKey(key)) {
          e.preventDefault()
          stop(state)
          return
        }
        if (key === 'Enter' && !state.get('.cut').hidden) return once(() => click('cut'))
        if (key === 'g' && !state.get('.levelTools').hidden) return once(() => click('grid'))
        if (!state.root.classList.contains('tool-active') && (key === 'c' || key === 'r' || key === 'm'))
          return once(() => click(key === 'c' ? 'crop' : key === 'r' ? 'level' : 'measure'))
      }
      navigationKey(state, e, key)
    },
    { signal: state.signal }
  )
}
