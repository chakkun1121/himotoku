import { overlay } from './overlay'
import { paintLayers } from './layers'
import { type Viewport } from '../../core'
import { type TilePainter } from '../tiles'
import { type EditorSession } from './session'

export function paint(
  state: EditorSession,
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  painter: TilePainter,
  overview = false
) {
  const remote = state.image.remote || state.image.layers?.[0].image.remote
  // Unedited IIIF pages can be drawn directly into the visible canvas.
  // Avoid a full-surface copy for each decoded tile on HiDPI WebKit.
  const direct =
    remote &&
    !overview &&
    !state.first &&
    !state.selected &&
    !state.grid &&
    !state.edit.angle &&
    !state.edit.x &&
    !state.edit.y &&
    state.edit.w === state.image.naturalWidth &&
    state.edit.h === state.image.naturalHeight
  if (!direct) ctx.clearRect(0, 0, v.width, v.height)
  ctx.save()
  ctx.translate(v.x, v.y)
  const scale = v.w / state.edit.w
  ctx.scale(scale, scale)
  if (direct) {
    painter.remote.paint(ctx, state.image, true)
    ctx.restore()
    return
  }
  ctx.beginPath()
  ctx.rect(0, 0, state.edit.w, state.edit.h)
  ctx.clip()
  const cx = state.image.naturalWidth / 2,
    cy = state.image.naturalHeight / 2
  ctx.translate(cx - state.edit.x, cy - state.edit.y)
  ctx.rotate((state.edit.angle * Math.PI) / 180)
  ctx.translate(-cx, -cy)
  if (remote) painter.remote.paint(ctx, state.image)
  else {
    painter.beginFrame()
    if (!state.image.layers) painter.paint(ctx, state.image)
    else {
      paintLayers(state, ctx, painter, overview)
    }
    painter.endFrame()
  }
  ctx.restore()
  if (overview) return
  overlay(state, ctx, v)
}
