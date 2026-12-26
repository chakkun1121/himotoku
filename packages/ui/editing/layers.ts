import { picking } from './pick'
import type { TilePainter } from '../tiles'
import type { EditorSession } from './session'

export function paintLayers(
  state: EditorSession,
  ctx: CanvasRenderingContext2D,
  painter: TilePainter,
  overview: boolean
) {
  if (!state.image.layers) return
  // A folder can contain thousands of pages. Invert the viewport once
  // and skip off-screen pages before allocating per-page transforms.
  const inverse = ctx.getTransform().inverse()
  const { width, height } = ctx.canvas
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height]
  ].map(([x, y]) => inverse.transformPoint({ x, y }))
  const xs = corners.map((p) => p.x),
    ys = corners.map((p) => p.y)
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys)
  const margin = (right - left) * painter.screensAhead
  const highlight = !overview && picking(state)
  const pairIndex = !overview && state.mode === 'seamToggle' ? state.seam.index : -1
  for (let i = 0; i < state.image.layers.length; i++) {
    const l = state.image.layers[i]
    if (l.x >= right + margin || l.x + l.w <= left - margin || l.y >= bottom || l.y + l.h <= top) continue
    ctx.save()
    ctx.translate(l.x, l.y)
    ctx.scale(l.w / l.image.naturalWidth, l.h / l.image.naturalHeight)
    if (pairIndex >= 0 && i > pairIndex) ctx.globalAlpha = 0.5
    painter.paint(ctx, l.image, true)
    if (highlight && state.exclude.pages.has(i)) {
      ctx.fillStyle = 'rgba(165,34,20,.55)'
      ctx.fillRect(0, 0, l.image.naturalWidth, l.image.naturalHeight)
    }
    if (pairIndex >= 0 && i <= pairIndex) {
      ctx.fillStyle = 'rgba(110,110,110,.42)'
      ctx.fillRect(0, 0, l.image.naturalWidth, l.image.naturalHeight)
    }
    ctx.restore()
  }
}
