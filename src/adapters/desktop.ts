import { readAppLink } from '../../packages/file-launch/iiif-link'
import build from '../../public/version.json'
import { listenForFiles } from '../../packages/file-launch'
import { openIIIF } from '../../packages/ui/iiif'
import type { Source } from '../../packages/core/raster'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { Gallery, type OpenedImage, type BackendAdapter } from '../../packages/core'
import { DesktopEdits } from './desktop-edits'
import { nativeRaster, metadataHeader } from './native-raster'

type Listing = { id: number, names: string[] }

export class TauriDesktopAdapter extends DesktopEdits {
  clearImageCache(){return invoke<void>("clear_image_cache")}
  readonly saveOnApply = true
  private active?: number
  private listening?: Promise<() => void>

  openHelp() { return invoke<void>('open_help') }
  tileBudget() { return invoke<number>('tile_budget') }
  metadataHeader = metadataHeader
  imageTags: NonNullable<BackendAdapter['imageTags']> = source => invoke('image_tags', {source})
  imageInfo: NonNullable<BackendAdapter['imageInfo']> = source => invoke('image_info', {source})

  private async folder(source: 'launch' | 'dialog' | 'drop' | 'recent', recent?:string) {
    const listing = await invoke<Listing | null>('open_gallery', { source, recent, active: this.active })
    if (!listing) return
    const { id, names } = listing
    const gallery = new Gallery(names, async index => {
      const source = { id, index }
      return nativeRaster(source,this,names[index])
    })
    const opened = await gallery.at(gallery.start)
    if (opened) this.active = id
    return opened
  }

  async launchImage(signal?:AbortSignal) {
    await this.listening
    const url = await invoke<string|null>('launch_url')
    if(!url)return this.folder('launch')
    if(/^https?:/i.test(url))return openIIIF(url,signal)
    const source=readAppLink(url,build.channel==='beta')
    return source?openIIIF(source,signal):undefined
  }

  override open(file?: File | File[]) {
    return file ? super.open(file) : this.folder('dialog')
  }

  onDrop(callback: (load: () => Promise<OpenedImage | undefined>) => void) {
    this.listening = listenForFiles({
      platform: 'desktop',
      open: callback,
      files: files => this.open(files),
      desktop: async open => {
        const files=await listen('image-dropped', () => open(() => this.folder('drop')))
        const links=await listen<string>('iiif-open',event=>open(async()=>{
          const source=readAppLink(event.payload,build.channel==='beta')
          return source?openIIIF(source):undefined
        }))
        return ()=>{links();files()}
      }
    })
    return this.listening
  }

  remember(source: Source) { return invoke<string>('remember_source',{source}) }
  reopen(key:string) { return this.folder('recent',key) }
  forget(key:string) { return invoke<void>('forget_source',{key}) }

}
