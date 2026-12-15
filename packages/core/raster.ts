import type { Layer } from './edit'
export type Region = { x: number, y: number, w: number, h: number, step: number }
export type Source = { id: number, index: number }
export type Raster = {
  naturalWidth: number
  naturalHeight: number
  source?: Source
  layers?: Layer[]
  seams?: [number,number][]
  tile?: (r: Region) => Promise<CanvasImageSource>
}

export function visibleTiles(image: Raster, scale: number, left: number, top: number, right: number, bottom: number) {
  const step = 2 ** Math.max(0, Math.floor(Math.log2(1 / scale)))
  const size = 512 * step
  const regions: Region[] = []
  const { naturalWidth: w, naturalHeight: h } = image
  for (let y = Math.max(0, Math.floor(top / size) * size); y < Math.min(h, bottom); y += size) {
    for (let x = Math.max(0, Math.floor(left / size) * size); x < Math.min(w, right); x += size) {
      regions.push({ x, y, step, w: Math.min(512, Math.ceil((w - x) / step)), h: Math.min(512, Math.ceil((h - y) / step)) })
    }
  }
  return regions
}
