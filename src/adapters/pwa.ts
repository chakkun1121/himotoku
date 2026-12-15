import type { BackendAdapter } from '../../packages/core'
import { listenForFiles, type Platform } from '../../packages/file-launch'
import { BrowserFallbackAdapter } from './browser'

export class FileAdapter extends BrowserFallbackAdapter {
  constructor(private readonly platform: Platform, private readonly host: Window = window) {
    super()
  }

  onDrop: NonNullable<BackendAdapter['onDrop']> = open => listenForFiles({
    platform: this.platform,
    host: this.host,
    open,
    files: files => this.open(files)
  })
}
