import type { Point } from './edit'

const clamp = (x: number, max: number) => Math.max(0, Math.min(max, x))

// Single images move relative to the centre. Leave enough image to grab again.
function panAxis(shift: number, viewport: number, image: number) {
  const limit = (viewport + image) / 2 - Math.min(64, viewport / 2, image / 2)
  return Math.max(-limit, Math.min(limit, shift))
}

// Coordinates in CSS pixels. Scrolls start at the right edge.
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
  get progress() { return this.isScroll && this.range ? this.offset / this.range : 0 }
  get x() {
    if (!this.isScroll) return (this.width - this.w) / 2 + this.offset
    return this.range ? this.offset - this.range : (this.width - this.w) / 2 + this.offset
  }
  get y() {
    if (!this.isScroll) return (this.height - this.h) / 2 + this.top
    return this.h <= this.height ? (this.height - this.h) / 2 + this.top : this.top
  }

  move(dx: number, dy = 0) {
    if (!this.isScroll) {
      this.offset = panAxis(this.offset + dx, this.width, this.w)
      this.top = panAxis(this.top + dy, this.height, this.h)
      return
    }
    this.offset = clamp(this.offset + dx, this.range)
    this.top = -clamp(-this.top - dy, Math.max(0, this.h - this.height))
  }
  get fitZoom() {
    if (!this.isScroll) return 1
    const margin = Math.min(24, this.width / 4, this.height / 4)
    return Math.min(this.height - 2 * margin, (this.width - 2 * margin) / this.aspect) / this.height
  }
  fit() {
    this.offset = this.top = 0
    this.zoom = this.fitZoom
    this.move(0)
  }
  doubleTap(point:Point) {
    if(Math.abs(this.zoom-1)<.001) this.scale(2,point.x,point.y)
    else if(!this.isScroll)this.fit()
    else {
      this.scale(1/this.zoom,point.x,point.y)
      this.zoom=1
      this.top=0
      this.move(0)
    }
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
    const left = x + dx - (x - oldX) * ratio
    const top = y + dy - (y - oldY) * ratio
    this.offset = this.isScroll ? left + this.range : left - (this.width - this.w) / 2
    this.top = this.isScroll ? top : top - (this.height - this.h) / 2
    this.move(0)
  }
  resize(width: number, height: number) {
    const fitted = this.zoom === this.fitZoom
    const progress = this.progress
    const oldHeight = this.h
    this.width = width
    this.height = height
    if (this.isScroll && fitted) return this.fit()
    this.top *= this.h / oldHeight
    this.offset = this.isScroll ? progress * this.range : this.offset * this.h / oldHeight
    this.move(0)
  }
}

export function inertia(speed: number, elapsed: number) {
  const decay = Math.exp(-elapsed / 220)
  return { speed: speed * decay, distance: speed * 220 * (1 - decay) }
}
