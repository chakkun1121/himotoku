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
