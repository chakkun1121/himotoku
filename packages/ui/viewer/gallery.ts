import { stop, reset } from './zoom'
import { draw } from './drawing'
import { open } from './open'
import { launchApp, offerApp } from '../app-dialog'
import { openIIIF } from '../iiif'
import { closeOptions } from './settings'
import { type ViewerSession } from './session'

export function step(state: ViewerSession, direction: 1 | -1) {
  if (!state.view) return
  stop(state)
  if (state.view.isScroll) {
    state.view.move(direction * state.view.width * 0.65)
    draw(state)
    return
  }
  if (state.cachedView || state.root.classList.contains('edit-mode')) return
  const gallery = state.current?.gallery
  const target = state.requested + direction
  if (!gallery || target < 0 || target >= gallery.names.length) return
  state.requested = target
  void open(state, () => gallery.at(target))
}

export function handOff(state: ViewerSession, source?: string) {
  try {
    const link = state.backend.appLink?.(source)
    if (link) launchApp(link)
  } catch {
    state.message.textContent = '画像のアドレスが不正です'
  }
}

export function bindGallery(state: ViewerSession) {
  state.next.onclick = () => step(state, 1)
  state.prev.onclick = () => step(state, -1)
  state.handoff.hidden = state.remoteHandoff.hidden = !state.backend.appLink
  state.handoff.onclick = () =>
    handOff(state, state.current?.url ?? (!state.current ? state.address.value.trim() : undefined))
  state.remoteHandoff.onclick = () => handOff(state, state.address.value.trim() || state.current?.url)
  state.backend.listenIIIF?.((source) => {
    state.address.value = source
    const openWeb = () => void open(state, (abort) => openIIIF(source, abort))
    if (source && state.backend.appLink) {
      try {
        return offerApp(state.root, state.backend.appLink(source), state.signal, openWeb)
      } catch {
        /* open reports invalid URLs */
      }
    }
    openWeb()
  }, state.signal)
  if (state.backend.launchImage) void open(state, state.backend.launchImage.bind(state.backend))
  state.root.querySelectorAll<HTMLButtonElement>('.open').forEach(
    (b) =>
      (b.onclick = () => {
        const show = state.get('.open-panel').hidden
        closeOptions(state)
        state.get('.open-panel').hidden = !show
      })
  )
  state.get('.local-file').onclick = () => {
    closeOptions(state)
    void open(state, () => state.backend.open())
  }
  state.get('.reset').onclick = () => reset(state)
}
