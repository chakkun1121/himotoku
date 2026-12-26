import { type OpenedImage } from '../../core'
import { releasePreview } from './preview'
import { resize } from './drawing'
import { type ViewerSession } from './session'

export function finishPreview(state: ViewerSession, result?: OpenedImage) {
  if (!state.cachedView || state.cachedView.loaded) return
  const { width, height } = state.cachedView.tiles
  if (
    result &&
    result.image.digest === state.cachedView.tiles.digest &&
    result.image.naturalWidth === width &&
    result.image.naturalHeight === height
  ) {
    state.cachedView.loaded = true
    state.painter.setPreview(state.cachedView.tiles)
  } else {
    releasePreview(state)
    resize(state)
  }
}
