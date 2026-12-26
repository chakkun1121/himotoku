import type { Edit, Format } from './edit'
import type { Raster } from './raster'
export type OpenedImage = {
  image: Raster
  name: string
  url?: string
  initialProgress?: number
  metadata?: Record<string,unknown>
  file?: File
  gallery?: Gallery
  position?: number
}

const natural = new Intl.Collator('ja', { numeric: true })

export class Gallery {
  readonly order: number[]
  readonly start: number

  constructor(readonly names: string[], private read: (index: number) => Promise<Raster>, private files?: File[]) {
    this.order = names.map((_, i) => i).sort((a, b) =>
      natural.compare(names[a], names[b]) || names[a].localeCompare(names[b]))
    this.start = this.order.indexOf(0)
  }

  async at(position: number): Promise<OpenedImage | undefined> {
    const index = this.order[position]
    if (index === undefined) return
    const image = await this.read(index)
    return { image, name: this.names[index], gallery: this, position, ...(this.files && {file:this.files[index]}) }
  }
}

export type AlignmentOptions = { pair?:[number,number], signal: AbortSignal, progress: (completed: number) => void }

export interface BackendAdapter {
  readonly saveOnApply?: boolean
  readonly browserHistory?: boolean
  appLink?(source?:string):string
  listenIIIF?(receive:(source:string)=>void,signal:AbortSignal):void
  openHelp?(): void | Promise<void>
  settingsPage?(show:boolean): void
  setFullscreen?(enabled:boolean): Promise<void>
  tileBudget?(): Promise<number>
  metadataHeader?(source: NonNullable<Raster['source']>): Promise<Uint8Array>
  imageTags?(source: NonNullable<Raster['source']>): Promise<Record<string,unknown>|null>
  imageInfo?(source: NonNullable<Raster['source']>): Promise<{path:string, size:number, modified:number|null}>
  fitWindow?(width: number, height: number): Promise<void>
  windowControls?: {
    isFullscreen(): Promise<boolean>
    setFullscreen(enabled:boolean): Promise<void>
    close(): Promise<void>
    minimize(): Promise<void>
    toggleMaximize(): Promise<void>
    isMaximized(): Promise<boolean>
    startDragging(): Promise<void>
  }
  download(ext: string, data: AsyncIterable<Uint8Array>): Promise<boolean>
  progress?: (percent: number) => void
  cached?: (digest:string)=>void
  clearImageCache?: ()=>Promise<void>
  preview?: (packet: ArrayBuffer) => void
  join?(image: OpenedImage, alignment?: AlignmentOptions, order?:number[]): Promise<Raster | undefined>
  trim?(image: Raster): Promise<Edit>
  save?(image: Raster, edit: Edit, format: Format, quality: number): Promise<boolean>
  onDrop?(callback: (load: () => Promise<OpenedImage | undefined>) => void): Promise<() => void>
  launchImage?(signal?:AbortSignal): Promise<OpenedImage | undefined>
  remember?(source: NonNullable<Raster['source']>): Promise<string>
  reopen?(key:string): Promise<OpenedImage | undefined>
  retain?(key:string):void
  forget?(key:string): Promise<void>
  open(file?: File | File[]): Promise<OpenedImage | undefined>
}

export { Viewport, inertia } from './viewport'
