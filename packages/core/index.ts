export interface BackendAdapter {
  launchImage?(): Promise<HTMLImageElement | undefined>
  startupImage?(): Promise<Blob | undefined>
  open(file?: File): Promise<HTMLImageElement | undefined>
}

const clamp = (x: number, max: number) => Math.max(0, Math.min(max, x))

// Coordinates in CSS pixels. Offset increases as the paper moves right.
export class Viewport {
  offset = 0
  top = 0
  zoom = 1
  constructor(public width: number, public height: number, public aspect: number) {}
  get h() { return this.height * this.zoom }
  get w() { return this.h * this.aspect }
  get range() { return Math.max(0, this.w - this.width) }
  get progress() { return this.range ? this.offset / this.range : 0 }
  get x() { return this.range ? this.offset - this.range : (this.width - this.w) / 2 }
  get y() { return this.h <= this.height ? (this.height - this.h) / 2 : this.top }

  move(dx: number, dy = 0) {
    this.offset = clamp(this.offset + dx, this.range)
    this.top = -clamp(-this.top - dy, Math.max(0, this.h - this.height))
  }
  scale(factor: number, x: number, y: number) {
    const oldX = this.x, oldY = this.y, oldZoom = this.zoom
    this.zoom = Math.max(0.1, Math.min(64, oldZoom * factor))
    const ratio = this.zoom / oldZoom
    this.offset = x - (x - oldX) * ratio + this.range
    this.top = y - (y - oldY) * ratio
    this.move(0)
  }
  resize(width: number, height: number) {
    const progress = this.progress
    this.top *= height / this.height
    this.width = width
    this.height = height
    this.offset = progress * this.range
    this.move(0)
  }
}

export function inertia(speed: number, elapsed: number) {
  const decay = Math.exp(-elapsed / 220)
  return { speed: speed * decay, distance: speed * 220 * (1 - decay) }
}
