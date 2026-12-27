import {preferences} from '../preferences'
import { type OpenedImage } from '../../core'
import { iiifCredit } from '../../core/iiif'
import { type ViewerSession } from './session'

export function updateCredit(state: ViewerSession, item: OpenedImage) {
  state.credit.hidden = !item.url
  state.credit.replaceChildren()
  state.credit.title = ''
  if (!item.url) return
  const { title, source } = iiifCredit(item.metadata, item.url)
  const short = source.replace(/^国立国会図書館 National Diet Library, JAPAN$/, '国立国会図書館')
  state.credit.title = [title, source, '画像情報を表示'].filter(Boolean).join('　')
  state.credit.setAttribute('aria-label', '出典　' + state.credit.title)
  for (const label of [title, '出典　' + short].filter(Boolean)) {
    const span = document.createElement('span')
    span.textContent = label
    state.credit.append(span)
  }
}

export function syncStatus(state: ViewerSession) {
  state.status.hidden = state.fullscreen || (!!state.view?.isScroll && !state.showProgress.checked)
}

export function imageError(reason: unknown, fallback: string) {
  const detail = reason instanceof Error ? reason.message : reason
  return typeof detail === 'string' &&
    (detail.startsWith('画像の展開に必要な') ||
      detail.includes('メモリが足りません') ||
      detail.startsWith('JPEG XL') ||
      detail.startsWith('JPEG 2000') ||
      detail.startsWith('この JPEG 2000'))
    ? detail
    : fallback
}

export function bindStatus(state: ViewerSession) {
  for (const label of state.root.querySelectorAll('.build-label'))
    label.textContent = import.meta.env.HIMOTOKU_VERSION
  state.showProgress.checked = preferences.getItem('himotoku:progress') !== '0'
  state.showProgress.onchange = () => {
    preferences.setItem('himotoku:progress', state.showProgress.checked ? '1' : '0')
    syncStatus(state)
  }
  state.threshold.value = preferences.getItem('himotoku:threshold') || '8'
}
