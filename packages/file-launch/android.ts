export const nativeDocuments = new WeakMap<File,string>()
export const nativeSizes = new WeakMap<File,number>()
export const nativeFiles = new WeakMap<File,string>()

export function receiveFiles(port: MessagePort) {
  return new Promise<File[]>((resolve, reject) => {
    const files: File[] = []
    let info: { name: string, type: string, native?: string, size?: number, document?:string } | undefined
    let chunks: BlobPart[] = []
    function fail() {
      port.close()
      reject(new Error('画像を受け取れませんでした'))
    }
    port.onmessageerror = fail
    port.onmessage = ({data}) => {
      try {
        if (data === 'error') return fail()
        if (data === 'done') {
          port.postMessage('ok')
          port.close()
          return resolve(files)
        }
        if (data === 'file-end' && info) {
          const file=new File(chunks, info.name, {type: info.type, lastModified: 0})
          if(info.document) nativeDocuments.set(file,info.document)
          if(info.native) {
            nativeFiles.set(file,info.native)
            // Native PNGs and TIFFs are represented by an empty File in the WebView.
            if(info.size !== undefined) nativeSizes.set(file,info.size)
          }
          files.push(file)
          chunks = []
          info = undefined
        } else if (data.startsWith('{')) {
          info = JSON.parse(data)
        } else {
          const text = atob(data)
          const bytes = new Uint8Array(text.length)
          for (let i = 0; i < text.length; ++i) bytes[i] = text.charCodeAt(i)
          chunks.push(new Blob([bytes]))
        }
        port.postMessage('ok')
      } catch { fail() }
    }
  })
}

// Send one bounded chunk at a time. The Android picker replies only after the
// document is open, and acknowledges the final close before we report success.
export async function saveDocument(port: MessagePort, ext: string, data: AsyncIterable<Uint8Array>) {
  if (port.onmessage) throw new Error('保存中です')
  const exchange = (message: string) => new Promise<string>((resolve, reject) => {
    port.onmessage = e => e.data === 'error' ? reject(new Error('保存できませんでした')) : resolve(e.data)
    port.onmessageerror = () => reject(new Error('保存先との通信に失敗しました'))
    port.postMessage(message)
  })
  let writing = false
  try {
    const reply = await exchange('save:' + ext)
    if (reply === 'cancel') return false
    if (reply !== 'ready') throw new Error('保存先を開けませんでした')
    writing = true
    for await (const chunk of data) {
      for (let i = 0; i < chunk.length; i += 32768) {
        const encoded = btoa(String.fromCharCode(...chunk.subarray(i, i + 32768)))
        await exchange('write:' + encoded)
      }
    }
    await exchange('finish')
    writing = false
    return true
  } finally {
    if (writing) await exchange('abort').catch(() => {})
    port.onmessage = port.onmessageerror = null
  }
}
