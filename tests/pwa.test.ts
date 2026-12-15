import { expect, test } from 'bun:test'
import { PwaAdapter } from '../src/adapters/pwa'
import type { OpenedImage } from '../packages/core'

test('PWA は一つのウィンドウで対応形式を受け取る', async () => {
  const manifest = await Bun.file('public/manifest.webmanifest').json()
  const [handler] = manifest.file_handlers
  expect(handler.action).toBe(manifest.start_url)
  expect(handler.launch_type).toBe('single-client')
  expect(manifest.launch_handler.client_mode).toBe('focus-existing')
  expect(Object.values(handler.accept).flat()).toEqual(['.jpg','.jpeg','.png','.webp','.gif'])
})

test('ファイル起動、複数選択、再起動時の受信と解除', async () => {
  const handle = (name: string) => ({ getFile: async () => new File([], name) })
  let launch: (params: { files?: ReturnType<typeof handle>[] }) => void
  class Viewer extends PwaAdapter {
    protected override async decode() {
      return { naturalWidth: 10, naturalHeight: 20 } as HTMLImageElement
    }
  }
  const viewer = new Viewer({ setConsumer(callback) { launch = callback } })
  const opens: Promise<OpenedImage | undefined>[] = []
  const dispose = await viewer.onDrop(load => opens.push(load()))
  launch!({})
  launch!({files: []})
  expect(opens.length).toBe(0)
  launch!({files: [handle('10.jpg'),handle('2.jpg')]})
  const first = await opens[0]
  expect(first?.name).toBe('2.jpg')
  expect((await first?.gallery?.at(1))?.name).toBe('10.jpg')
  launch!({files: [handle('続き.png')]})
  expect((await opens[1])?.name).toBe('続き.png')
  dispose()
  launch!({files: [handle('別.png')]})
  expect(opens.length).toBe(2)
})
