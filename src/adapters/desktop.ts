import { invoke } from '@tauri-apps/api/core'
import { BrowserFallbackAdapter } from './browser'

export class TauriDesktopAdapter extends BrowserFallbackAdapter {
  async launchImage() {
    const bytes = await invoke<ArrayBuffer>('launch_image')
    if (!bytes.byteLength) return
    const name = await invoke<string>('launch_filename')
    return this.open(new File([bytes], name))
  }

  async startupImage() {
    const bytes = await invoke<ArrayBuffer>('startup_image')
    if (!bytes.byteLength) return
    const header = new Uint8Array(bytes)[0]
    const type = header === 0x89 ? 'image/png' : header === 0xff ? 'image/jpeg'
      : header === 0x52 ? 'image/webp' : 'image/svg+xml'
    return new Blob([bytes], { type })
  }
}
