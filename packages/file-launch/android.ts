export const nativeFiles = new WeakMap<File,string>()

export function receiveFiles(port: MessagePort) {
  return new Promise<File[]>((resolve, reject) => {
    const files: File[] = []
    let info: { name: string, type: string, native?: string } | undefined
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
          const file=new File(chunks, info.name, {type: info.type})
          if(info.native) nativeFiles.set(file,info.native)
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
