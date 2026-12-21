import type { Raster } from './raster'

export type Point = { x: number, y: number }
export type Rect = Point & { w: number, h: number }
export type Edit = Rect & { angle: number }
export type Layer = Rect & { image: Raster }
export type Format = 'png' | 'webp' | 'jpg' | 'tiff' | 'jxl' | 'jp2' | 'j2k' | 'btf' | 'bmp'

export function original(image: Raster): Edit {
  return { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight, angle: 0 }
}

export function level(a: Point, b: Point) {
  if (a.x === b.x && a.y === b.y) throw new Error('異なる二点を選んでください')
  const degrees = Math.atan2(a.y - b.y, b.x - a.x) * 180 / Math.PI
  return (degrees + 270) % 180 - 90
}

export function join(images: Raster[], seams: [number,number][] = [], h = images[0].naturalHeight): Raster {
  let width = 0
  let y = 0, min = 0, max = h
  const layers = images.map((image, i) => {
    const w = Math.max(1, Math.round(image.naturalWidth * h / image.naturalHeight))
    const [overlap, dy] = seams[i-1] ?? [0,0]
    width += w - Math.min(w-1, overlap)
    y += dy
    min = Math.min(min, y)
    max = Math.max(max, y+h)
    return { image, x: -width, y, w, h }
  })
  for (const layer of layers) { layer.x += width; layer.y -= min }
  return { naturalWidth: width, naturalHeight: max-min, layers, seams: images.slice(1).map((_,i)=>seams[i]??[0,0]) }
}

// Preserve the original coordinate scale even when the first page is removed.
export function excludePages(image:Raster, excluded:ReadonlySet<number>, edit:Edit) {
  const layers=image.layers!
  const keep=layers.map((_,i)=>i).filter(i=>!excluded.has(i))
  if(!keep.length)throw Error('一枚以上残してください')
  const seams=keep.slice(1).map((i,k):[number,number]=>
    keep[k]===i-1 ? image.seams![i-1] : [0,0])
  const next=join(keep.map(i=>layers[i].image),seams,layers[0].h)
  const area={...edit}
  // Keep the trimmed margins. Do not silently discard an incompatible crop.
  area.w+=next.naturalWidth-image.naturalWidth
  area.h+=next.naturalHeight-image.naturalHeight
  if(area.w<=0||area.h<=0)throw Error('切り取りを元に戻してから画像を外してください')
  return {image:next,edit:area}
}

export function selection(edit: Edit, a: Point, b: Point): Edit {
  const x = Math.max(0, Math.floor(Math.min(a.x, b.x)))
  const y = Math.max(0, Math.floor(Math.min(a.y, b.y)))
  const w = Math.min(edit.w, Math.ceil(Math.max(a.x, b.x))) - x
  const h = Math.min(edit.h, Math.ceil(Math.max(a.y, b.y))) - y
  if (w <= 0 || h <= 0) throw new Error('画像の内側を指定してください')
  return { angle: edit.angle, x: edit.x + x, y: edit.y + y, w, h }
}

// Keep the chosen aspect exact in original image pixels, even at an edge or
// when dragging towards the upper left. The fixed corner stays under the pointer.
export function selectedArea(edit:Edit,a:Point,b:Point,ratio:string):Edit {
  if(!ratio)return selection(edit,a,b)
  const [rw,rh]=ratio.split(':').map(Number)
  if(![rw,rh].every(n=>Number.isSafeInteger(n)&&n>0))throw new Error('比率が不正です')
  const clip=(p:number,max:number)=>Math.round(Math.max(0,Math.min(max,p)))
  const x=clip(a.x,edit.w),y=clip(a.y,edit.h)
  const dx=clip(b.x,edit.w)-x,dy=clip(b.y,edit.h)-y
  const scale=Math.floor(Math.min(Math.abs(dx)/rw,Math.abs(dy)/rh))
  if(!scale)throw new Error('選択範囲を広げてください')
  const w=rw*scale,h=rh*scale
  return {x:edit.x+x-(dx<0?w:0),y:edit.y+y-(dy<0?h:0),w,h,angle:edit.angle}
}
