import { fillsPhone } from '../android-frame.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { adb, evaluate, wait } from './device.mjs'

export const bounds = () =>
  evaluate(`(()=>{
  const button = document.querySelector('.toggle').getBoundingClientRect()
  const rail = document.querySelector('nav').getBoundingClientRect()
  const x = button.x+button.width/2, y = button.y+button.height/2
  return {x,y,w:innerWidth,h:innerHeight,scale:devicePixelRatio,railX:rail.x,buttonX:button.x,
    hit:!!document.elementFromPoint(x,y)?.closest('.toggle')}
})()`)

export const viewport = () =>
  evaluate(`(()=>{
  const root=document.querySelector('main').getBoundingClientRect()
  const body=getComputedStyle(document.body)
  return {width:innerWidth,height:innerHeight,scale:devicePixelRatio,
    w:root.width+parseFloat(body.left)+parseFloat(body.right),
    h:root.height+parseFloat(body.top)+parseFloat(body.bottom)}
})()`)

export async function checkSize(name, floating = false) {
  const frame = await viewport()
  console.log(name, frame)
  assert(Math.abs(frame.width - frame.w) <= 1 && Math.abs(frame.height - frame.h) <= 1)
  if (await evaluate("document.querySelector('main').classList.contains('immersive')"))
    assert(await evaluate("!document.querySelector('.toggle').offsetWidth"))
  else assert((await bounds()).hit)
  // SurfaceFlinger may still serve the previous display frame after wm size.
  // Poll for the matching frame, keeping the real pixel-size assertions.
  const tolerance = Math.ceil(frame.scale) + 1
  const start = Date.now()
  const screen = await wait(() => {
    const png = adb('exec-out', 'screencap', '-p')
    const width = png.readUInt32BE(16),
      height = png.readUInt32BE(20)
    const w = frame.width * frame.scale,
      h = frame.height * frame.scale
    if (floating) return w < width && h <= height + tolerance && png
    if (Math.abs(w - width) > tolerance || Math.abs(h - height) > tolerance) return false
    if (!fillsPhone(png)) {
      writeFileSync('emulator-results/' + name + '-pending.png', png)
      return false
    }
    console.log(name, 'paper fills display after', Date.now() - start, 'ms')
    return png
  })
  writeFileSync('emulator-results/' + name + '.png', screen)
}
