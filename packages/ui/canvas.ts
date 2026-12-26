import type { Raster, Region } from '../core/raster'

// Changing either dimension reallocates the canvas. Shrink first so switching
// between portrait and landscape never allocates a long-edge square.
export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number) {
  if (canvas.height>height) canvas.height=height
  if (canvas.width!==width) canvas.width=width
  if (canvas.height<height) canvas.height=height
}

export function viewport(m:DOMMatrix, width:number, height:number) {
  const inv=m.inverse()
  const corners=[[0,0],[width,0],[0,height],[width,height]].map(([x,y])=>inv.transformPoint({x,y}))
  const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y)
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
  return {left,right,top,bottom}
}

export function addGap(path:Path2D, image:Raster, r:Region, matrix:DOMMatrix) {
  const hole=new Path2D()
  hole.rect(r.x,r.y,Math.min(r.w*r.step,image.naturalWidth-r.x),Math.min(r.h*r.step,image.naturalHeight-r.y))
  path.addPath(hole,matrix)
}

export function release(image:CanvasImageSource) {
  if (image instanceof HTMLCanvasElement) image.width=0
  else if (typeof ImageBitmap!=='undefined' && image instanceof ImageBitmap) image.close()
}
