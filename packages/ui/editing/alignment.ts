import { bind } from './actions'
import { setImage } from './load'
import { type EditorSession } from './session'

export function confirmAlignment(state: EditorSession, target?: number) {
  state.pair = target
  if (state.pair === undefined) state.close()
  state.el('alignInfo').hidden = state.el('alignStart').hidden = state.stop.disabled = false
  state.status.textContent =
    state.pair === undefined
      ? '対象　' + state.order.length + '枚'
      : '右から' + (state.pair + 1) + '枚目と' + (state.pair + 2) + '枚目を照合'
  state.dialog.showModal()
}

export function cancelAlignment(state: EditorSession) {
  if (!state.running) return state.dialog.close()
  state.stop.disabled = true
  state.status.textContent = '中止中'
  state.running.abort()
}

export function bindAlignment(state: EditorSession) {
  bind(state, 'align', () => confirmAlignment(state))
  bind(state, 'autoPair', () => {
    if (state.mode === 'seamToggle' && state.seam.index >= 0) confirmAlignment(state, state.seam.index)
  })
  bind(state, 'alignCancel', cancelAlignment.bind(null, state))
  state.dialog.oncancel = (e) => {
    e.preventDefault()
    cancelAlignment(state)
  }
  bind(state, 'alignStart', async () => {
    if (state.running) return
    const controller = (state.running = new AbortController())
    const total = state.pair === undefined ? state.order.length : 2
    const target = state.pair
    const progress = (done: number) => {
      if (controller === state.running && !controller.signal.aborted)
        state.status.textContent = '照合中　' + done + '／' + total + '枚'
    }
    state.el('alignStart').hidden = state.el('alignInfo').hidden = true
    state.stop.focus()
    progress(0)
    try {
      const joined = await state.backend.join!(
        state.opened,
        {
          signal: controller.signal,
          progress,
          pair:
            target === undefined
              ? undefined
              : [state.image.layers![target].image.source!.index, state.image.layers![target + 1].image.source!.index]
        },
        state.order
      )
      if (!joined || controller.signal.aborted) return
      if (target !== undefined) {
        const match = joined.seams?.[0]
        if (state.mode === 'seamToggle' && state.seam.index === target && match) {
          const scale = state.image.layers![target].h / joined.layers![0].h
          state.seam.apply(match[0] * scale, match[1] * scale)
        }
        return
      }
      setImage(state, joined)
      state.reset()
    } catch (error) {
      if (!controller.signal.aborted) throw error
    } finally {
      if (state.running === controller) {
        state.running = undefined
        state.dialog.close()
      }
    }
  })
  bind(state, 'separate', () => {
    state.order = state.opened.gallery!.order
    setImage(state, state.opened.image)
    state.reset()
  })
}
