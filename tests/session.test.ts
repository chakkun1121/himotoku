import { expect, mock, test } from 'bun:test'
import type { OpenedImage } from '../packages/core'
import { finishPreview } from '../packages/ui/viewer/finish'
import { bindPreview, releasePreview } from '../packages/ui/viewer/preview'
import type { ViewerSession } from '../packages/ui/viewer/session'
import { save } from '../packages/ui/editing/save'
import type { EditorSession } from '../packages/ui/editing/session'

function previewFixture() {
  const controller = new AbortController()
  const previous = { zoom: 2 }
  const tiles = { width: 3000, height: 2000, digest: 'original', close: mock() }
  const setPreview = mock()
  const state = {
    cachedView: { tiles, previous, loaded: false },
    signal: controller.signal,
    nav: { offsetWidth: 0 },
    root: { clientWidth: 0, classList: { remove: mock() } },
    painter: { setPreview },
    loading: { hidden: false }
  } as unknown as ViewerSession
  bindPreview(state)
  return { state, tiles, controller, previous, setPreview }
}

function opened(digest: string, width = 3000): OpenedImage {
  return { image: { digest, naturalWidth: width, naturalHeight: 2000 } } as OpenedImage
}

test('プレビューの読み込みを中断すると元の倍率に戻り、二重解放しない', () => {
  const { state, controller, tiles, previous } = previewFixture()
  controller.abort()
  releasePreview(state)
  expect(state.view).toBe(previous)
  expect(state.loading.hidden).toBe(true)
  expect(tiles.close).toHaveBeenCalledTimes(1)
})

test('内容または寸法が違うキャッシュを本画像に重ねない', () => {
  for (const result of [opened('other'), opened('original', 3001)]) {
    const { state, tiles, setPreview } = previewFixture()
    finishPreview(state, result)
    expect(setPreview).not.toHaveBeenCalled()
    expect(state.cachedView).toBeUndefined()
    expect(tiles.close).toHaveBeenCalledTimes(1)
  }
})

test('一致したタイルは描画側へ一度だけ渡す', () => {
  const { state, tiles, setPreview } = previewFixture()
  finishPreview(state, opened('original'))
  finishPreview(state)
  releasePreview(state)
  expect(setPreview).toHaveBeenCalledTimes(1)
  expect(setPreview).toHaveBeenCalledWith(tiles)
  expect(tiles.close).not.toHaveBeenCalled()
})

test('ネイティブ保存で JPEG 2000 と JPEG XL の可逆と指定品質を区別する', async () => {
  const area = { x: 0, y: 0, w: 5, h: 7, angle: 0 }
  const image = { source: { id: 1, index: 0 } }
  for (const format of ['jp2', 'j2k', 'jxl']) {
    for (const reversible of [true, false]) {
      const write = mock(async () => true)
      const state = {
        image, format, reversible, version: 1, message: {}, close: mock(),
        hasCompressionMode: () => true, input: () => ({ value: '87' }),
        backend: { save: write }
      } as unknown as EditorSession
      expect(await save(state, area)).toBe(true)
      expect(write).toHaveBeenCalledWith(image, area, format, reversible ? 0 : 87)
    }
  }
})
