// Changing either dimension reallocates the canvas. Shrink first so switching
// between portrait and landscape never allocates a long-edge square.
export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number) {
  if (canvas.height>height) canvas.height=height
  if (canvas.width!==width) canvas.width=width
  if (canvas.height<height) canvas.height=height
}
