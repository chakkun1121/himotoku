import { trackPreview } from './opening-preview'
import { type OpenedImage } from '../../core'
import { releasePreview } from './preview'
import { resize } from './drawing'
import { reset } from './zoom'
import { closeOptions } from './settings'
import { updateCredit, imageError } from './status'
import { finishPreview } from './finish'
import { LargeWebImage, showWebLimit } from '../../file-launch/web-limit'
import { type ViewerSession } from './session'

export async function open(state: ViewerSession, load: (signal: AbortSignal) => Promise<OpenedImage | undefined>) {
  state.opening?.abort()
  if (state.cachedView) {
    releasePreview(state)
    resize(state)
  }
  state.opening = new AbortController()
  const request = ++state.serial
  const phase = { accepting: true, completed: false }
  trackPreview(state, request, phase)
  state.message.textContent = ''
  state.loading.textContent = '読み込み中'
  state.backend.progress = (percent) => {
    if (request === state.serial)
      state.loading.textContent =
        percent === 100 ? (state.cachedView ? '読み込み中' : '描画中') : '読み込み中　' + percent + '％'
  }
  const busy = window.setTimeout(() => {
    if (request === state.serial) state.loading.hidden = false
  }, 160)
  try {
    const result = await load(state.opening.signal)
    if (request === state.serial) state.message.textContent = ''
    if (!result || state.signal.aborted || state.serial !== request) {
      result?.image.dispose?.()
      return
    }
    phase.accepting = false
    state.details.close()
    const navigating = result.gallery !== undefined && result.gallery === state.current?.gallery
    state.recents.discardPending()
    state.current?.image.dispose?.()
    state.painter.clear()
    state.painter.setPreview()
    state.navigatorUI.clear()
    state.current = result
    updateCredit(state, result)
    state.address.value = result.url ?? ''
    state.root.dispatchEvent(new Event('picture-loaded'))
    state.editor.load(result)
    phase.completed = true
    finishPreview(state, result)
    state.requested = result.position ?? 0
    state.get('.cover').hidden = true
    closeOptions(state)
    state.root.classList.add('reading')
    reset(state, result.initialProgress)
    state.recents.remember(result)
    state.onOpen?.(result.name)
    if (!navigating)
      void state.backend.fitWindow?.(result.image.naturalWidth, result.image.naturalHeight).catch(console.error)
  } catch (e) {
    if (request !== state.serial || state.signal.aborted) return
    if (e instanceof LargeWebImage) return showWebLimit(state.root, e)
    console.error(e)
    state.message.textContent = imageError(e, '画像を読み込めませんでした')
  } finally {
    phase.accepting = false
    clearTimeout(busy)
    if (request === state.serial) {
      finishPreview(state)
      state.loading.hidden = !state.cachedView
      state.preview.hidden = true
      state.preview.width = 1
      if (!state.current) state.get('.cover').hidden = false
    }
  }
}
