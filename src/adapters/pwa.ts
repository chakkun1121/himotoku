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
    const queue = this.queue
    if (!queue) return () => {}
    queue.setConsumer(({ files }) => {
      if (!files?.length) return
      open(async () => this.open(await Promise.all(files.map(handle => handle.getFile()))))
    })
    return () => queue.setConsumer(() => {})
  }
}
