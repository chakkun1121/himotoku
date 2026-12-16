import type { Edit, Format, Point } from './edit'
import type { Raster } from './raster'
export type OpenedImage = {
  image: Raster
  name: string
  gallery?: Gallery
  position?: number
}

const natural = new Intl.Collator('ja', { numeric: true })

export class Gallery {
  readonly order: number[]
  readonly start: number

  constructor(readonly names: string[], private read: (index: number) => Promise<Raster>) {
    this.order = names.map((_, i) => i).sort((a, b) =>
      natural.compare(names[a], names[b]) || names[a].localeCompare(names[b]))
    this.start = this.order.indexOf(0)
  }

  async at(position: number): Promise<OpenedImage | undefined> {
    const index = this.order[position]
    if (index === undefined) return
    const image = await this.read(index)
    return { image, name: this.names[index], gallery: this, position }
  }
}

export interface BackendAdapter {
  setFullscreen?(enabled:boolean): Promise<void>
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
  preview?: (packet: ArrayBuffer) => void
  join?(image: OpenedImage, align: boolean): Promise<Raster>
  trim?(image: Raster): Promise<Edit>
  save?(image: Raster, edit: Edit, format: Format, quality: number): Promise<boolean>
  onDrop?(callback: (load: () => Promise<OpenedImage | undefined>) => void): Promise<() => void>
  launchImage?(): Promise<OpenedImage | undefined>
  startupImage?(): Promise<Blob | undefined>
  open(file?: File | File[]): Promise<OpenedImage | undefined>
}

const clamp = (x: number, max: number) => Math.max(0, Math.min(max, x))

// Coordinates in CSS pixels. Offset increases as the paper moves right.
export class Viewport {
  offset = 0
  top = 0
  zoom = 1
  constructor(public width: number, public height: number, public aspect: number, public threshold = 8) {}
  get isScroll() { return this.aspect >= this.threshold }
  get h() {
    if (this.isScroll) return this.height * this.zoom
    // Leave room for the edge handle, even when the toolbar is hidden.
    const margin = Math.min(24, this.width / 4, this.height / 4)
    return Math.min(this.height - 2 * margin, (this.width - 2 * margin) / this.aspect) * this.zoom
  }
  get w() { return this.h * this.aspect }
  get range() { return Math.max(0, this.w - this.width) }
  get progress() { return this.range ? this.offset / this.range : 0 }
  get x() { return this.range ? this.offset - this.range : (this.width - this.w) / 2 }
  get y() { return this.h <= this.height ? (this.height - this.h) / 2 : this.top }

  move(dx: number, dy = 0) {
    this.offset = clamp(this.offset + dx, this.range)
    this.top = -clamp(-this.top - dy, Math.max(0, this.h - this.height))
  }
  get fitZoom() {
    if (!this.isScroll) return 1
    const margin = Math.min(24, this.width / 4, this.height / 4)
    return Math.min(this.height - 2 * margin, (this.width - 2 * margin) / this.aspect) / this.height
  }
  fit() {
    this.zoom = this.fitZoom
    this.move(0)
  }
  pinch(a: Point, b: Point, next: Point) {
    const distance = (p: Point) => Math.max(1, Math.hypot(p.x - b.x, p.y - b.y))
    this.scale(distance(next) / distance(a), (a.x + b.x) / 2, (a.y + b.y) / 2,
      (next.x - a.x) / 2, (next.y - a.y) / 2)
  }
  scale(factor: number, x: number, y: number, dx = 0, dy = 0) {
    const oldX = this.x, oldY = this.y, oldZoom = this.zoom
    this.zoom = Math.max(Math.min(0.1, this.fitZoom), Math.min(64, oldZoom * factor))
    const ratio = this.zoom / oldZoom
    this.offset = x + dx - (x - oldX) * ratio + this.range
    this.top = y + dy - (y - oldY) * ratio
    this.move(0)
  }
  resize(width: number, height: number) {
    const fitted = this.zoom === this.fitZoom
    const progress = this.progress
    const oldHeight = this.h
    this.width = width
    this.height = height
    if (fitted) return this.fit()
    this.top *= this.h / oldHeight
    this.offset = progress * this.range
    this.move(0)
  }
}

export function inertia(speed: number, elapsed: number) {
  const decay = Math.exp(-elapsed / 220)
  return { speed: speed * decay, distance: speed * 220 * (1 - decay) }
}
