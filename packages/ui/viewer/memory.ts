import { draw, resize } from './drawing'
import { type ViewerSession } from './session'

export function trim(state: ViewerSession) {
  if (!document.hidden && state.current) {
    state.resumePrefetch = performance.now() + 10000
    state.painter.trim()
    state.navigatorUI.trim()
    return
  }
  state.painter.clear()
  state.navigatorUI.clear()
  if (!document.hidden) draw(state)
}

export function bindMemory(state: ViewerSession) {
  if (state.backend.tileBudget) {
    let revision = 0
    const refresh = async () => {
      if (!state.current || document.hidden || state.signal.aborted || performance.now() < state.resumePrefetch)
        return
      const check = ++revision
      const budget = await state.backend.tileBudget!().catch(() => 0)
      if (
        check === revision &&
        performance.now() >= state.resumePrefetch &&
        !state.signal.aborted &&
        !document.hidden &&
        state.painter.setBudget(budget)
      )
        draw(state)
    }
    const timer = window.setInterval(refresh, 1000)
    state.signal.addEventListener('abort', () => clearInterval(timer))
    document.addEventListener('visibilitychange', refresh, { signal: state.signal })
    state.root.addEventListener('picture-loaded', refresh, { signal: state.signal })
  }
  window.addEventListener('himotoku-trim', trim.bind(null, state), { signal: state.signal })
  window.addEventListener('himotoku-iiif-trim', trim.bind(null, state), { signal: state.signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) trim(state)
      else resize(state)
    },
    { signal: state.signal }
  )
}
