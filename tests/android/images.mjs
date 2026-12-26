import assert from 'node:assert/strict'
import { adb, command, evaluate, shot, wait } from './device.mjs'
import { withGreenImage } from './media.mjs'
import { checkEditor } from './editor.mjs'

export async function checkWorksheet() {
  await evaluate("document.querySelector('nav .printing').click()")
  const panel = "document.querySelector('.printing-panel > div').shadowRoot"
  await wait(() => evaluate(`!!${panel}?.querySelector('.frame canvas')`))
  await evaluate(`${panel}.querySelector('.tabs button:last-child').click()`)
  await wait(() => evaluate(`!!${panel}.querySelector('[name=wsMemo]:checked')`))
  assert(
    await evaluate(`(()=>{
    const b=${panel}.querySelector('.pdf'),r=b.getBoundingClientRect()
    return getComputedStyle(b).writingMode==='vertical-rl'&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1
  })()`),
  )
  shot('worksheet')
  adb('shell', 'input', 'keyevent', '4')
  await wait(() => evaluate("!document.querySelector('dialog.printing-panel').open"))
  console.log('PASS: vertical worksheet preview, PDF button and Android back')
}

export async function checkDoubleTap() {
  const centre = await evaluate(`(()=>{
    const c=document.querySelector('canvas'),r=c.getBoundingClientRect()
    return {x:r.x+r.width/2,y:r.y+r.height/2}
  })()`)
  const alpha = () =>
    evaluate(
      `(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(c.width/2,8,1,1).data[3]})()`,
    )
  assert.equal(await alpha(), 0)
  for (const expected of [255, 0]) {
    for (let i = 0; i < 2; i++) {
      await command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [centre] })
      await command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await wait(
      async () => (await alpha()) === expected && (await evaluate("!document.querySelector('.tap-zoom')")),
    )
  }
  console.log('PASS: Android double tap zoom and fit')
}

export async function checkImages() {
  if (!(await evaluate("!!document.querySelector('.desktop-tools')"))) return
  if (process.env.HIMOTOKU_TEST_JP2) {
    for (const ext of ['jp2', 'jxl']) {
      await withGreenImage('large-green.' + ext, ext, () => {
        console.log('PASS: Android ' + ext + ' intent and decoded pixels')
      })
    }
  }
  await withGreenImage('green.tif', 'tif', async () => {
    if (await evaluate("!!document.querySelector('dialog.printing-panel')")) await checkWorksheet()
    if (process.env.HIMOTOKU_TEST_CACHE) await checkDoubleTap()
    if (await evaluate("!!document.querySelector('.vertical-control')")) await checkEditor()
    await evaluate("document.querySelector('.combine').click()")
    assert(await evaluate("!!document.querySelector('.install-prompt[open]')"))
    console.log('PASS: Android TIFF intent, LZW pixels and desktop install prompt')
  })
}
