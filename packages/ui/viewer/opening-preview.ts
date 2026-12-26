import { draw } from './drawing'
import { readTiles } from '../preview-cache'
import { stop, reset } from './zoom'
import { closeOptions } from './settings'
import type { ViewerSession } from './session'

export function trackPreview(
  state: ViewerSession,
  request: number,
  phase: { accepting: boolean; completed: boolean }
) {
  state.preview.hidden = true
  state.backend.cached = (digest) => {
    void readTiles(digest)
      .then((tiles) => {
        if (!tiles) return
        if (
          request !== state.serial ||
          state.signal.aborted ||
          state.cachedView ||
          state.root.classList.contains('edit-mode')
        )
          return tiles.close()
        // TIFF and warm native opens can return dimensions before the first
        // viewport has rendered. Keep the user's existing view in that case.
        if (!phase.accepting) {
          if (!phase.completed || state.current?.image.digest !== digest || !state.current.image.tile)
            return tiles.close()
          state.painter.setPreview(tiles)
          if (state.painter.ready || state.message.textContent) return
          state.cachedView = { tiles, loaded: true }
          state.root.classList.add('cached-loading')
          state.loading.hidden = false
          state.loading.textContent = '読み込み中'
          draw(state)
          return
        }
        stop(state)
        closeOptions(state)
        state.preview.hidden = true
        state.get('.cover').hidden = true
        state.cachedView = { tiles, previous: state.view, loaded: false }
        state.root.classList.add('cached-loading')
        state.loading.hidden = false
        state.loading.textContent = '読み込み中'
        reset(state)
      })
      .catch(console.warn)
  }
  state.backend.preview = (packet) => {
    if (state.cachedView) return
    if (!phase.accepting || request !== state.serial || state.signal.aborted) return
    const [width, height, y] = new Uint32Array(packet, 0, 3)
    if (!y) {
      state.preview.width = width
      state.preview.height = height
      state.preview.hidden = false
      state.get('.cover').hidden = true
    }
    const pixels = new Uint8ClampedArray(packet, 12)
    state.preview.getContext('2d')!.putImageData(new ImageData(pixels, width), 0, y)
  }
}
