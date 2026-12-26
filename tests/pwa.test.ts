import { expect, test } from 'bun:test'
import { FileAdapter } from '../src/adapters/pwa'
import type { OpenedImage } from '../packages/core'
// Keep native launch coverage in the focused Android CI command.
import './native-file-cases'

test('PWA は一つのウィンドウで対応形式を受け取る', async () => {
  const manifest = await Bun.file('public/manifest.webmanifest').json()
  const [handler] = manifest.file_handlers
  expect(manifest.id).toBe('./')
  expect(manifest.scope).toBe('./')
  expect(manifest.start_url).toBe('./app/')
  expect(handler.action).toBe(manifest.start_url)
  expect(handler.launch_type).toBe('single-client')
  expect(manifest.launch_handler.client_mode).toBe('focus-existing')
  expect(Object.values(handler.accept).flat()).toEqual(['.jpg','.jpeg','.jpe','.jfif','.png','.webp','.gif','.tif','.tiff','.btf','.tf8','.bigtiff','.jp2','.jpg2','.j2k','.j2c','.jpc','.jxl','.bmp'])
})

test('ファイル起動、複数選択、再起動時の受信と解除', async () => {
  const handle = (name: string) => ({ getFile: async () => new File([], name) })
  let launch: (params: { files?: ReturnType<typeof handle>[] }) => void
  class Viewer extends FileAdapter {
    protected override async decode() {
      return { naturalWidth: 10, naturalHeight: 20 } as HTMLImageElement
    }
  }
  const viewer = new Viewer('web', {
    location: {href:'https://example.test/'}, navigator: {},
    launchQueue: { setConsumer(callback: typeof launch) { launch = callback } }
  } as unknown as Window)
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

test('スマホの横向き指定とファイル共有', async () => {
  const manifest = await Bun.file('public/manifest.webmanifest').json()
  expect(manifest.orientation).toBe('landscape')
  expect(manifest.share_target.method).toBe('POST')
  expect(manifest.share_target.params.files[0].name).toBe('images')
})

test('Web の大容量ファイルはハッシュ計算の前に止める', async()=>{
  const viewer=new FileAdapter('web',{location:{protocol:'https:'}} as Window)
  let read=false
  const file={name:'巨大.png',size:256*1024*1024+1,slice(){read=true;throw Error()}} as unknown as File
  await expect(viewer.open(file)).rejects.toThrow('256 MiB')
  expect(read).toBe(false)
})

test('iOS アプリでは JXL・JP2 のワーカー上限を超えたら OS に渡す。PWA には渡さない',async()=>{
  class Viewer extends FileAdapter {
    protected override async decode() {
      return {naturalWidth:3000,naturalHeight:2000} as HTMLImageElement
    }
  }
  for(const ext of ['jp2','jxl']){
    const file={name:'scan.'+ext,type:'image/'+ext,size:240*1024*1024,slice(){throw Error()}} as unknown as File
    const viewer=(protocol:string)=>new Viewer('web',{location:{protocol}} as Window)
    await expect(viewer('https:').open(file)).rejects.toThrow('メモリが足りません')
    expect((await viewer('himotoku:').open(file))?.name).toBe(file.name)
  }
})
