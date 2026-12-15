import type { BackendAdapter } from '../../packages/core'
import { BrowserFallbackAdapter } from './browser'

interface FileLaunchQueue {
  setConsumer(handler: (launch: { files?: Pick<FileSystemFileHandle, 'getFile'>[] }) => void): void
}

export class PwaAdapter extends BrowserFallbackAdapter {
  constructor(private readonly queue = (window as Window & { launchQueue?: FileLaunchQueue }).launchQueue) {
    super()
  }

  // Keep OS launches on the same loading, cancellation and error path as drops.
  onDrop: NonNullable<BackendAdapter['onDrop']> = async open => {
    if (typeof window !== 'undefined') {
      const url = new URL(location.href)
      const share = url.searchParams.get('share')
      if (share && navigator.serviceWorker?.controller) {
        url.searchParams.delete('share')
        history.replaceState(null, '', url)
        open(async () => {
          const files = await new Promise<File[]>((resolve, reject) => {
            const {port1, port2} = new MessageChannel()
            const timer = setTimeout(() => { port1.close(); reject(new Error('共有の期限切れ')) }, 10000)
            port1.onmessage = event => {
              clearTimeout(timer)
              port1.close()
              resolve(event.data)
            }
            navigator.serviceWorker.controller!.postMessage({share}, [port2])
          })
          return this.open(files)
        })
      }
    }
    const queue = this.queue
    if (!queue) return () => {}
    queue.setConsumer(({ files }) => {
      if (!files?.length) return
      open(async () => this.open(await Promise.all(files.map(handle => handle.getFile()))))
    })
    return () => queue.setConsumer(() => {})
  }
}
