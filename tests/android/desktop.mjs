import assert from 'node:assert/strict'
import { adb, command, delay, evaluate, freeformTask, shot, wait } from './device.mjs'

export async function checkDesktop() {
  const task = await freeformTask()
  const taskId = task.match(/#(\d+)/)[1]
  console.log('Googlebook Desktop Preview', task)
  await evaluate('window.__desktopSession=true')
  for (const width of [960, 1440]) {
    adb('shell', 'am', 'task', 'resize', taskId, '100', '100', String(100 + width), '940')
    await wait(() => evaluate(`Math.abs(innerWidth*devicePixelRatio-${width})<5`))
    await delay(1300)
    const point = await evaluate(`(()=>{
      const el=document.querySelector('.toggle'), r=el.getBoundingClientRect()
      const x=r.x+r.width/2, y=r.y+r.height/2
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))}
    })()`)
    assert(point.hit)
    shot('desktop-' + width)
    for (const hidden of [true, false]) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await command('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 })
      }
      await wait(() => evaluate("document.querySelector('nav').hidden === " + hidden))
    }
  }
  await evaluate("document.querySelector('.cover .open').click()")
  await wait(() => evaluate("!document.querySelector('.open-panel').hidden"))
  adb('shell', 'input', 'keyevent', 'KEYCODE_ESCAPE')
  await wait(() => evaluate("document.querySelector('.open-panel').hidden"))
  assert.equal(await evaluate('window.__desktopSession'), true)
  console.log('PASS: Googlebook Desktop Preview resize, mouse, keyboard and WebView continuity')
}
