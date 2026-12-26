import { type Viewport } from '../../core'
import { drawFrame } from '../crop-frame'
import { frame } from './area'
import { type Point } from '../../core/edit'
import { type EditorSession } from './session'
export function overlay(state: EditorSession, ctx: CanvasRenderingContext2D, v: Viewport) {
  ctx.save()
  if (state.grid) {
    ctx.strokeStyle = '#777a'
    ctx.beginPath()
    for (let x = 0; x < v.width; x += 48) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, v.height)
    }
    for (let y = 0; y < v.height; y += 48) {
      ctx.moveTo(0, y)
      ctx.lineTo(v.width, y)
    }
    ctx.stroke()
  }
  if (state.mode === 'seamToggle') state.seam.paint(ctx)
  if (state.selected) drawFrame(ctx, frame(state, v, state.selected), v.width, v.height)
  const pos = (p: Point) => ({ x: v.x + (p.x * v.w) / state.edit.w, y: v.y + (p.y * v.h) / state.edit.h })
  if (state.first && state.mode === 'measure') {
    const a = pos(state.first),
      b = pos(state.last ?? state.first)
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    for (const p of [a, b]) ctx.rect(p.x - 3, p.y - 3, 6, 6)
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.strokeStyle = '#ac352a'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  if (state.first && state.mode === 'level') {
    ctx.strokeStyle = '#cc3f1b'
    ctx.lineWidth = 2
    const a = pos(state.first)
    ctx.strokeRect(a.x - 3, a.y - 3, 6, 6)
    if (state.last) {
      const b = pos(state.last)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }
  ctx.restore()
}
