import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

export async function testMotion(page, service, visible) {
  await page.keyboard.press('Home')
  await delay(350)
  const motion=await page.evaluate(async()=>{
    const canvas=document.querySelector('.reading > canvas')
    const progress=document.querySelector('output')
    const ctx=canvas.getContext('2d')
    const clear=ctx.clearRect, draw=ctx.drawImage
    let draws=0
    ctx.clearRect=function(...args){
      if (args[2]===canvas.width && args[3]===canvas.height) draws++
      return clear.apply(this,args)
    }
    ctx.drawImage=function(...args){
      if (args[0]===canvas) draws++
      return draw.apply(this,args)
    }
    const start=performance.now()
    for(let i=0;i<24;i++){
      canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:10,cancelable:true}))
      await new Promise(requestAnimationFrame)
    }
    await new Promise(resolve=>setTimeout(resolve,120))
    delete ctx.clearRect
    delete ctx.drawImage
    return {draws,elapsed:performance.now()-start,actual:progress.textContent,
      expected:(24000/(canvas.clientHeight*18-canvas.clientWidth)).toFixed(1)+'%'}
  })
  assert.equal(motion.actual,motion.expected)
  assert(motion.draws>0 && motion.draws<=Math.ceil(motion.elapsed/32)+1,JSON.stringify(motion))
  // Check the first moved frame before a replacement network tile can arrive.
  const retained=await page.evaluate(async()=>{
    const canvas=document.querySelector('.reading > canvas')
    const progress=document.querySelector('output')
    const before=progress.textContent
    window.dispatchEvent(new Event('himotoku-iiif-trim'))
    canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:40,cancelable:true}))
    for (let i=0;i<20 && progress.textContent===before;i++) await new Promise(requestAnimationFrame)
    return progress.textContent!==before &&
      canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data[3]===255
  })
  assert(retained,'panning after a cache trim must preserve visible pixels during reload')
  await delay(550)
  service.hold=true
  const resizePixels=await page.evaluate(async()=>{
    const root=document.querySelector('.reading')
    const canvas=root.querySelector('canvas')
    const ctx=canvas.getContext('2d')
    window.dispatchEvent(new Event('himotoku-iiif-trim'))
    const width=canvas.width
    root.style.width='90%'
    for (let i=0; i<10 && canvas.width===width; i++) await new Promise(requestAnimationFrame)
    return [canvas.width<width,...[.25,.5,.75].map(x=>
      ctx.getImageData(canvas.width*x,canvas.height/2,1,1).data[3])]
  })
  service.hold=false
  assert.deepEqual(resizePixels,[true,255,255,255],'resize preserves overlapping pixels until tiles arrive')
  await delay(750)
  await page.evaluate(()=>{
    const canvas=document.querySelector('.reading > canvas')
    canvas.width=canvas.width
    canvas.dispatchEvent(new Event('contextrestored'))
  })
  await delay(350)
  assert(await visible(),'the IIIF canvas repaints after context restoration')
  console.log('OK  右端で再描画を停止し、連続スクロールの移動量を維持',motion)
}
