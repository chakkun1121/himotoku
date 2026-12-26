import { type ViewerSession } from './session'

export function releasePreview(state: ViewerSession) {
  if (!state.cachedView) return
  if (!state.cachedView.loaded) state.view = state.cachedView.previous
  if (!state.cachedView.loaded) state.cachedView.tiles.close()
  state.cachedView = undefined
  state.root.classList.remove('cached-loading')
  state.loading.hidden = true
}

export function bindPreview(state: ViewerSession) {
  state.signal.addEventListener('abort', releasePreview.bind(null, state))
}
