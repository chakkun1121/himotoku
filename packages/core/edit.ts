import type { Raster } from './raster'

export type Point = { x: number, y: number }
export type Rect = Point & { w: number, h: number }
export type Edit = Rect & { angle: number }
export type Layer = Rect & { image: Raster }
export type Format = 'png' | 'webp' | 'jpg' | 'tiff'

export function original(image: Raster): Edit {
  return { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight, angle: 0 }
}

export function level(a: Point, b: Point) {
  if (a.x === b.x && a.y === b.y) throw new Error('異なる二点を選んでください')
  const degrees = Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI
  return (degrees + 270) % 180 - 90
}

export function join(images: Raster[], seams: [number,number][] = []): Raster {
  const h = images[0].naturalHeight
  let width = 0
  let y = 0, min = 0, max = h
  const layers = images.map((image, i) => {
    const w = Math.max(1, Math.round(image.naturalWidth * h / image.naturalHeight))
    const [overlap, dy] = seams[i-1] ?? [0,0]
    width += w - Math.min(w-1, Math.max(0, overlap))
    y += dy
    min = Math.min(min, y)
    max = Math.max(max, y+h)
    return { image, x: -width, y, w, h }
  })
  for (const layer of layers) { layer.x += width; layer.y -= min }
  return { naturalWidth: width, naturalHeight: max-min, layers, seams }
}

export function selection(edit: Edit, a: Point, b: Point): Edit {
  const x = Math.max(0, Math.floor(Math.min(a.x, b.x)))
  const y = Math.max(0, Math.floor(Math.min(a.y, b.y)))
  const w = Math.min(edit.w, Math.ceil(Math.max(a.x, b.x))) - x
  const h = Math.min(edit.h, Math.ceil(Math.max(a.y, b.y))) - y
  if (w <= 0 || h <= 0) throw new Error('画像の内側を指定してください')
  return { angle: edit.angle, x: edit.x + x, y: edit.y + y, w, h }
}
