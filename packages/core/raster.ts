import type { Layer } from './edit'
export type Region = { x: number, y: number, w: number, h: number, step: number }
export type Source = { id: number, index: number }
export type Raster = {
  naturalWidth: number
  naturalHeight: number
  tileWidth?: number
  tileHeight?: number
  factors?: number[]
  remote?: boolean
  source?: Source
  layers?: Layer[]
  seams?: [number,number][]
  dispose?: () => void
  tile?: (r: Region) => Promise<CanvasImageSource>
}

export function visibleTiles(image: Raster, scale: number, left: number, top: number, right: number, bottom: number) {
  const ideal = 2 ** Math.max(0, Math.floor(Math.log2(1 / scale)))
  const step = image.factors ? Math.max(1,...image.factors.filter(n=>n<=ideal)) : ideal
  const tw = image.tileWidth ?? 512, th = image.tileHeight ?? 512
  const sx = tw * step, sy = th * step
  const regions: Region[] = []
  const { naturalWidth: w, naturalHeight: h } = image
  for (let y = Math.max(0, Math.floor(top / sy) * sy); y < Math.min(h, bottom); y += sy) {
    for (let x = Math.max(0, Math.floor(left / sx) * sx); x < Math.min(w, right); x += sx) {
      regions.push({ x, y, step, w: Math.min(tw, Math.ceil((w - x) / step)), h: Math.min(th, Math.ceil((h - y) / step)) })
    }
  }
  return regions
}
