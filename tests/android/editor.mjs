import assert from 'node:assert/strict'
import { delay, evaluate, shot, tap, wait } from './device.mjs'

export async function checkEditor() {
  await evaluate(`(()=>{
    const q=s=>document.querySelector(s)
    if(q('nav').hidden) q('.toggle').click()
    q('.editing').click()
    q('.level').click()
    q('.angle').scrollIntoView({block:'center'})
  })()`)
  await delay(550)
  const slider = await evaluate(`(()=>{
    const a=document.querySelector('.angle').getBoundingClientRect()
    const d=document.querySelector('.degrees').getBoundingClientRect()
    return {x:a.x+a.width/2,y:a.y,h:a.height,w:a.width,dh:d.height,dw:d.width,scale:devicePixelRatio}
  })()`)
  assert(slider.h > slider.w * 2 && slider.dh > slider.dw * 2)
  const tapAngle = async (fraction) => {
    tap({ ...slider, y: slider.y + slider.h * fraction })
    await delay(450)
    return evaluate("Number(document.querySelector('.degrees').value)")
  }
  assert((await tapAngle(0.2)) > 0)
  assert((await tapAngle(0.8)) < 0)
  shot('editor-level')
  if (await evaluate("!!document.querySelector('nav .cut')")) {
    const confirm = await evaluate(`(()=>{
      const b=document.querySelector('nav .cut')
      const r=b.getBoundingClientRect()
      return {x:r.x+r.width/2,y:r.y+r.height/2,scale:devicePixelRatio,visible:!!r.height&&!b.disabled&&getComputedStyle(b).color!==getComputedStyle(b).backgroundColor}
    })()`)
    assert(confirm.visible)
    tap(confirm)
    await wait(() =>
      evaluate("document.querySelector('.levelTools').hidden && !!document.querySelector('.edit-mode')"),
    )
    console.log('PASS: confirm angle from the right rail without leaving edit mode')
  }
  if (await evaluate("!!document.querySelector('.ratio-picker')")) {
    await evaluate("document.querySelector('.crop').click(); document.querySelector('.ratio').click()")
    const choice = await evaluate(`(()=>{
      const item=document.querySelector('.ratio-picker[open] button[value="4:5"] span')
      const r=item.getBoundingClientRect()
      return {x:r.x+r.width/2,y:r.y+r.height/2,h:r.height,w:r.width,scale:devicePixelRatio}
    })()`)
    assert(choice.h > choice.w)
    await delay(550) // Let the system compositor present the newly opened dialog.
    shot('editor-ratio')
    tap(choice)
    await wait(() =>
      evaluate("document.querySelector('.ratio').value==='4:5' && !document.querySelector('.ratio-picker').open"),
    )
    console.log('PASS: vertical crop ratio dialog and touch selection')
  }
  assert.deepEqual(
    await evaluate(
      "Array.from(document.querySelectorAll('nav button')).filter(b=>b.offsetHeight).map(b=>b.className)",
    ),
    ['cut', 'cancelEdit'],
  )
  await evaluate("document.querySelector('.cancelEdit').click()")
  assert(await evaluate("!!document.querySelector('.edit-mode .crop').offsetHeight"))
  await evaluate("document.querySelector('.cancelEdit').click()")
  console.log('PASS: vertical text input and touch control of the angle slider')
}
