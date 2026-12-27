import assert from 'node:assert/strict'
import { app, close, delay, desktop, evaluate, shot, wait } from './android/device.mjs'
import { clearSystemPrompts } from './android/prompts.mjs'
import { checkDesktop } from './android/desktop.mjs'
import { checkFullscreen } from './android/fullscreen.mjs'
import { checkWindowing } from './android/windowing.mjs'
import { checkImages } from './android/images.mjs'
import { checkScanCache } from './android/cache.mjs'

async function test() {
  await clearSystemPrompts()
  await wait(() => evaluate("!!window.imagePicker && !!document.querySelector('.toggle')"))
  if (!desktop) await wait(() => evaluate('innerWidth>innerHeight'))
  await delay(1200)
  // The optional update link follows the installed version in the same label.
  const label = await evaluate("document.querySelector('main > .build-label').firstChild.nodeValue")
  console.log('Launch:', app, label)
  if (app.endsWith('beta')) assert.match(label, /ベータ版 v[0-9.]+~beta[.][0-9]+ · [0-9a-f]{7}$/)
  await clearSystemPrompts()
  shot('windowed')
  if (app.endsWith('beta') || label.startsWith('開発版')) {
    await evaluate("document.querySelector('.cover .open').click()")
    await wait(() => evaluate("!document.querySelector('.open-panel').hidden"))
    const layout = await evaluate(`(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect()
      const panel=box('.open-panel'), rail=box('nav'), root=box('main')
      return {gap:root.right-rail.right, center:panel.left+panel.width/2-(root.left+rail.left)/2}
    })()`)
    assert(Math.abs(layout.gap) < 1 && Math.abs(layout.center) < 1, JSON.stringify(layout))
    await delay(1200)
    shot('open')
    await evaluate("document.querySelector('.close-open').click()")
  }
  if (desktop) return checkDesktop()
  await checkFullscreen()
  await checkWindowing()
  await checkImages()
}
try {
  await test()
  if (!desktop && process.env.HIMOTOKU_TEST_CACHE) await checkScanCache()
} finally {
  close()
}
