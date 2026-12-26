import { draw } from './drawing'
import { type ViewerSession } from './session'

export function drawMotion(state: ViewerSession) {
  const image = state.current?.image
  // Native tiles cross the IPC boundary. Accumulate every input delta, but
  // only request tiles for the final position of each display frame.
  const native = image?.source || image?.layers?.[0]?.image.source
  if (!native && !image?.remote) return draw(state)
  if (state.motionFrame || state.motionTimer || document.hidden) return
  function render(now: number) {
    state.motionFrame = 0
    if (document.hidden || state.signal.aborted) return
    state.lastMotion = now
    draw(state)
  }
  // A pending timeout sleeps between frames instead of waking WebKit on
  // every refresh. The last delta is rendered even when input has stopped.
  const interval = image?.remote ? (state.canvas.width * state.canvas.height > 3000000 ? 60 : 1000 / 30) : 0
  const wait = interval - (performance.now() - state.lastMotion)
  if (wait <= 0) state.motionFrame = requestAnimationFrame(render)
  else
    state.motionTimer = window.setTimeout(() => {
      state.motionTimer = 0
      if (!document.hidden) state.motionFrame = requestAnimationFrame(render)
    }, wait)
}
