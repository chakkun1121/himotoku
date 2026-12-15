import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { Gallery, type OpenedImage } from '../../packages/core'
import { BrowserFallbackAdapter } from './browser'

type Listing = { id: number, names: string[] }

export class TauriDesktopAdapter extends BrowserFallbackAdapter {
  private active?: number

  private async folder(source: 'launch' | 'dialog' | 'drop') {
    const listing = await invoke<Listing | null>('open_gallery', { source, active: this.active })
    if (!listing) return
    const { id, names } = listing
    const gallery = new Gallery(names, async index => {
      const bytes = await invoke<ArrayBuffer>('gallery_image', { id, index })
      return this.decode(new Blob([bytes]))
    })
    const opened = await gallery.at(gallery.start)
    if (opened) this.active = id
    return opened
  }

  launchImage() { return this.folder('launch') }

  override open(file?: File) {
    return file ? super.open(file) : this.folder('dialog')
  }

  onDrop(callback: (load: () => Promise<OpenedImage | undefined>) => void) {
    return listen('image-dropped', () => callback(() => this.folder('drop')))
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
