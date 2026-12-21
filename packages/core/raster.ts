import type { Layer } from './edit'
export type Region = { x: number, y: number, w: number, h: number, step: number }
export type Source = { id: number, index: number }
export type Raster = {
  digest?: string
  digestReady?: Promise<void>
  onDemand?: boolean
  naturalWidth: number
  naturalHeight: number
  tileWidth?: number
  tileHeight?: number
  factors?: number[]
  remote?: boolean
  adaptive?: boolean
  source?: Source
  metadataHeader?:()=>Promise<Uint8Array>
  layers?: Layer[]
  seams?: [number,number][]
  dispose?: () => void
  tile?: (r: Region, signal?: AbortSignal) => Promise<CanvasImageSource>
}

export function visibleTiles(image: Raster, scale: number, left: number, top: number, right: number, bottom: number): Region[]
export function visibleTiles(image: Raster, scale: number, left: number, top: number, right: number, bottom: number, limit: number): Region[] | undefined
export function visibleTiles(image: Raster, scale: number, left: number, top: number, right: number, bottom: number, limit=Infinity) {
  const ideal = image.adaptive ? Math.max(1,Math.round(1/scale)) : 2 ** Math.max(0, Math.floor(Math.log2(1 / scale)))
  const step = image.factors?.length ? image.factors.reduce((best,n)=>n<=ideal && n>best?n:best,1) : ideal
  const tw = image.tileWidth ?? 512, th = image.tileHeight ?? 512
  const sx = tw * step, sy = th * step
  const regions: Region[] = []
  const { naturalWidth: w, naturalHeight: h } = image
  const startX=Math.max(0,Math.floor(left/sx)*sx), startY=Math.max(0,Math.floor(top/sy)*sy)
  const cols=Math.ceil((Math.min(w,right)-startX)/sx), rows=Math.ceil((Math.min(h,bottom)-startY)/sy)
  if (cols<=0 || rows<=0) return regions
  if (cols*rows>limit) return undefined
  for (let y = startY; y < Math.min(h, bottom); y += sy) {
    for (let x = startX; x < Math.min(w, right); x += sx) {
      regions.push({ x, y, step, w: Math.min(tw, Math.ceil((w - x) / step)), h: Math.min(th, Math.ceil((h - y) / step)) })
    }
  }
  return regions
}

// Native tiles support arbitrary power-of-two sampling. A 4K viewport just
// below a zoom boundary can otherwise need over 128 MiB for the staging
// canvas alone, plus another copy in the visible tile cache.
export function displayTiles(image:Raster, scale:number, left:number, top:number, right:number, bottom:number) {
  if (!image.source || image.factors?.length || image.adaptive)
    return visibleTiles(image,scale,left,top,right,bottom)
  // Include one partially visible edge per axis. Panning by a pixel must
  // not switch resolution back and forth at a tile boundary.
  const span=(size:number, extent:number, tile:number)=>
    Math.min(Math.ceil(size/tile),Math.ceil(extent/tile)+1)
  let step=2**Math.max(0,Math.floor(Math.log2(1/scale)))
  while (step<2**31 && span(image.naturalWidth,right-left,(image.tileWidth??512)*step) *
    span(image.naturalHeight,bottom-top,(image.tileHeight??512)*step)>64) step*=2
  return visibleTiles(image,1/step,left,top,right,bottom)
}
