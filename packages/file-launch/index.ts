import { LargeWebImage } from './web-limit'
import { receiveFiles } from './android'

export type Platform = 'desktop' | 'android' | 'web'
export function platform(native: boolean, userAgent = navigator.userAgent): Platform {
  if (!native || /iPhone|iPad/i.test(userAgent)) return 'web'
  return /Android/i.test(userAgent) ? 'android' : 'desktop'
}

export const fileHandles = new WeakMap<File, FileSystemFileHandle>()

export interface FileLaunchQueue {
  setConsumer(handler: (launch: { files?: Pick<FileSystemFileHandle, 'getFile'>[] }) => void): void
}

type Host = Window & { imagePicker?: MessagePort, fileLaunchReady?: boolean, launchQueue?: FileLaunchQueue }
type Reader = () => Promise<File[]>

function sharedFiles(worker: ServiceWorker, share: string) {
  return new Promise<File[]>((resolve, reject) => {
    const {port1, port2} = new MessageChannel()
    const timer = setTimeout(() => { port1.close(); reject(new Error('共有の期限切れ')) }, 10000)
    port1.onmessage = event => {
      clearTimeout(timer)
      port1.close()
      resolve(event.data)
    }
    worker.postMessage({share}, [port2])
  })
}

// A lazy reader lets callers start their progress UI before file I/O begins.
// Desktop adapters can retain native references instead of copying large buffers.
export function listenForFiles<T>(options: {
  platform: Platform
  open: (load: () => Promise<T>) => void
  files: (files: File[]) => Promise<T>
  desktop?: (open: (load: () => Promise<T>) => void) => Promise<() => void>
  host?: Host
}): Promise<() => void> {
  const {platform, open, files, desktop} = options
  if (platform === 'desktop') {
    if (!desktop) throw new Error('Desktop file handler missing')
    return desktop(open)
  }
  const host = options.host ?? window as Host
  const deliver = (read: Reader) => open(async () => files(await read()))
  if (platform === 'android') {
    const receive = (event: MessageEvent) => {
      const port = event.ports[0]
      if (event.data === 'file-picker' && port && event.source === null) {
        host.imagePicker?.close()
        host.imagePicker=port
      }
      if (event.data === 'file-launch' && port && event.source === null)
        deliver(() => receiveFiles(port))
    }
    host.addEventListener('message', receive)
    host.fileLaunchReady = true
    return Promise.resolve(() => {
      host.imagePicker?.close()
      delete host.imagePicker
      delete host.fileLaunchReady
      host.removeEventListener('message', receive)
    })
  }
  const url = new URL(host.location.href)
  const share = url.searchParams.get('share')
  const worker = host.navigator.serviceWorker?.controller
  if (share && worker) {
    url.searchParams.delete('share')
    host.history.replaceState(null, '', url)
    deliver(() => share==='oversize'?Promise.reject(new LargeWebImage()):sharedFiles(worker, share))
  }
  const queue = host.launchQueue
  queue?.setConsumer(({files}) => {
    if (files?.length) deliver(() => Promise.all(files.map(async handle => {
      const file=await handle.getFile()
      if(typeof FileSystemFileHandle!=='undefined' && handle instanceof FileSystemFileHandle)
        fileHandles.set(file,handle)
      return file
    })))
  })
  return Promise.resolve(() => queue?.setConsumer(() => {}))
}
