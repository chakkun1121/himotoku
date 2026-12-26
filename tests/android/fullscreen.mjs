import assert from 'node:assert/strict'
import { adb, delay, evaluate, shot, wait } from './device.mjs'
import { clearSystemPrompts } from './prompts.mjs'

export async function checkFullscreen() {
  await evaluate("document.querySelector('.fullscreen').click()")
  await wait(() => evaluate("!!document.querySelector('.touch-fullscreen .collapsed')"))
  await delay(1600)
  await clearSystemPrompts()
  assert(
    await evaluate(
      "!document.querySelector('.toggle').offsetWidth && !document.querySelector('output').offsetWidth",
    ),
  )
  // The emulator retains its history between tests. Three cards can cover
  // a fixed coordinate, and long-pressing a button is not a viewer gesture.
  const touch = await evaluate(`(()=>{
    for(const vertical of [.16,.45,.8])for(const fraction of [.2,.8,.12,.88,.5]){
      const x=innerWidth*fraction,y=innerHeight*vertical
      const target=document.elementFromPoint(x,y)
      if(target?.matches('main,main > canvas') || (target?.closest('.cover') && !target.closest('button,a')))return [Math.round(x*devicePixelRatio),Math.round(y*devicePixelRatio)]
    }
  })()`)
  assert.ok(touch, 'No exposed viewer surface for the long press')
  const [x, y] = touch.map(String)
  adb('shell', 'input', 'swipe', x, y, x, y, '850')
  await wait(() => evaluate("!!document.querySelector('.fullscreen-menu[open] [data-action=fullscreen]')"))
  shot('menu')
  await evaluate("document.querySelector('.fullscreen-menu [data-action=dismiss]').click()")
  console.log('PASS: Android fullscreen long press menu')
}
