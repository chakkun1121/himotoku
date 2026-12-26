import { expect, test } from 'bun:test'

test('Android から分割された複数画像を受け取る', async () => {
  const {receiveFiles} = await import('../packages/file-launch/android')
  const {port1, port2} = new MessageChannel()
  const result = receiveFiles(port1)
  for (const name of ['絵巻.png','続き.png']) {
    port2.postMessage(JSON.stringify({name, type:'image/png'}))
    port2.postMessage(btoa('first'))
    port2.postMessage(btoa('second'))
    port2.postMessage('file-end')
  }
  port2.postMessage('done')
  const files = await result
  expect(files.map(f => f.name)).toEqual(['絵巻.png','続き.png'])
  expect(await files[0].text()).toBe('firstsecond')
  port2.close()
})

test('実行環境の判定とデスクトップ固有のファイル参照を維持する', async () => {
  const { platform, listenForFiles } = await import('../packages/file-launch')
  expect(platform(true, 'Android')).toBe('android')
  expect(platform(false, 'Android')).toBe('web')
  expect(platform(true, 'Linux')).toBe('desktop')
  let result: Promise<number> | undefined
  let disposed = false
  const stop = await listenForFiles<number>({
    platform: 'desktop',
    files: async () => { throw Error('unreachable') },
    open: load => { result = load() },
    desktop: async open => {
      open(async () => 42)
      return () => { disposed = true }
    }
  })
  expect(await result).toBe(42)
  stop()
  expect(disposed).toBe(true)
})

test('Android の PNG は本体を転送せずメタデータだけで受け取る',async()=>{
  const {receiveFiles,nativeFiles}=await import('../packages/file-launch/android')
  const {port1,port2}=new MessageChannel()
  const result=receiveFiles(port1)
  const native='a'.repeat(32)
  port2.postMessage(JSON.stringify({name:'scroll.png',type:'image/png',native}))
  port2.postMessage('file-end')
  port2.postMessage('done')
  const [file]=await result
  expect(nativeFiles.get(file)).toBe(native)
  expect(file.size).toBe(0)
  port2.close()
})

test('Android の保存先選択をキャンセルした場合はデータを送らず、再試行時は分割して保存', async () => {
  const {saveDocument} = await import('../packages/file-launch/android')
  const {port1,port2}=new MessageChannel()
  const messages:string[]=[]
  port2.onmessage=event=>{
    messages.push(event.data)
    port2.postMessage(event.data==='save:png' ? messages.length===1?'cancel':'ready' : 'ok')
  }
  async function* bytes(){yield new Uint8Array(32769)}
  expect(await saveDocument(port1,'png',bytes())).toBe(false)
  expect(messages).toEqual(['save:png'])
  expect(await saveDocument(port1,'png',bytes())).toBe(true)
  expect(messages.map(v=>v.split(':')[0])).toEqual(['save','save','write','write','finish'])
  port1.close()
  port2.close()
})
