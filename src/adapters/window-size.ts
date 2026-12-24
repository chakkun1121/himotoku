type Point = { x: number, y: number }
type Size = { width: number, height: number }

// Tauri monitor bounds and window coordinates are physical pixels, including
// negative origins on secondary displays. Only the UI minimum is in CSS pixels.
export function imageWindow(image: Size, area: {position: Point, size: Size}, scale: number, origin: Point) {
  const width = Math.min(area.size.width, Math.max(Math.ceil(320 * scale), image.width))
  const height = Math.min(area.size.height, Math.max(Math.ceil(280 * scale), image.height))
  const x = Math.max(area.position.x, Math.min(origin.x, area.position.x + area.size.width - width))
  const y = Math.max(area.position.y, Math.min(origin.y, area.position.y + area.size.height - height))
  return {width,height,x,y}
}

// A compositor can ignore a move request or report (0,0) for a window
// that is actually near an edge. Never rely on a move to rescue a resize.
export function linuxNeedsMaximize(area:{position:Point,size:Size}, origin:Point|null,
  outer:Size, resize?:{inner:Size,target:Size}) {
  const dx=resize ? resize.target.width-resize.inner.width : 0
  const dy=resize ? resize.target.height-resize.inner.height : 0
  const width=outer.width+dx, height=outer.height+dy
  if(width>area.size.width || height>area.size.height)return true
  if(!origin || (origin.x===0 && origin.y===0))return dx>0 || dy>0
  const left=origin.x-area.position.x, top=origin.y-area.position.y
  return left<0 || top<0 || left+width>area.size.width || top+height>area.size.height
}
