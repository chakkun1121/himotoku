import { bind } from './actions'
import { pick, picking } from './pick'
import { excludePages } from '../../core/edit'
import { sync, setImage } from './load'
import { type EditorSession } from './session'

export function bindCombine(state: EditorSession) {
  bind(state, 'exclude', () => pick(state, true))
  bind(state, 'backCombine', () => pick(state, false))
  bind(state, 'trash', () => {
    if (!picking(state) || !state.exclude.pages.size) return
    const result = state.image.layers ? excludePages(state.image, state.exclude.pages, state.edit) : undefined
    state.order = state.order.filter((_, i) => !state.exclude.pages.has(i))
    if (result) {
      state.image = result.image
      state.edit = result.edit
      sync(state)
      state.reset()
    }
    pick(state, false)
    state.message.textContent = '連結から外しました　残り' + state.order.length + '枚'
  })
  bind(state, 'plain', async () => {
    const id = state.version
    state.plain.disabled = true
    state.message.textContent = '画像の大きさを確認中　' + state.opened.gallery!.names.length + '枚'
    try {
      const joined = await state.backend.join!(state.opened, undefined, state.order)
      if (id !== state.version || !joined) return
      setImage(state, joined)
      state.reset()
    } finally {
      state.plain.disabled = false
    }
  })
}
