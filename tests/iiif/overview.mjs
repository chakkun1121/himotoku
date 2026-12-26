import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

export async function testOverview(page, {base,pages,calls}, visible) {
  await page.locator('.cover .open').click()
  await page.locator('.open-panel .remote').click()
  await page.locator('.address').fill(base+'manifest.json')
  await page.locator('.connect').click()
  await page.waitForSelector('.reading .minimap')
  const credit=page.locator('.iiif-credit')
  assert.equal(await credit.textContent(),'試験絵巻出典　試験資料館')
  const bounds=await credit.boundingBox()
  assert(bounds.y+bounds.height <= (await page.locator('output').boundingBox()).y)
  await credit.click()
  const details=await page.locator('.image-details .tag-list').textContent()
  assert(details.includes('出典試験資料館')&&details.includes('利用条件'+base+'rights'))
  await page.locator('.image-details header button').click()
  const filled=()=>page.evaluate(count=>{
    const c=document.querySelector('.minimap canvas')
    const ctx=c.getContext('2d')
    return Array.from({length:count},(_,i)=>ctx.getImageData((i+.5)*c.width/count,c.height/2,1,1).data[3]).every(a=>a===255)
  },pages)
  for(let i=0;i<100 && calls.length<=pages*2 && !await filled();i++) await delay(60)
  assert(await visible(),'the initial IIIF view is painted')
  // No redraws or progress updates when the user scrolls past the right edge.
  const updates=await page.evaluate(async()=>{
    const canvas=document.querySelector('.reading > canvas')
    const progress=document.querySelector('output')
    let mutations=0
    const observer=new MutationObserver(()=>mutations++)
    observer.observe(progress,{childList:true})
    for (let i=0;i<10;i++) {
      canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,cancelable:true}))
      await new Promise(requestAnimationFrame)
    }
    observer.disconnect()
    return mutations
  })
  assert.equal(updates,0)
  const loaded=calls.length
  await delay(350)
  assert(calls.length<=pages*2,'IIIF tile requests: '+calls.length+' for '+pages+' pages')
  assert(await filled(),'all minimap tiles visible')
  await page.evaluate(()=>window.dispatchEvent(new Event('himotoku-iiif-trim')))
  await delay(250)
  assert(await filled(),'memory pressure does not erase the minimap')
  assert(await visible(),'memory pressure does not erase the visible canvas')
  assert.equal(calls.length,loaded)
  await page.keyboard.press('0')
  await page.waitForFunction(count=>{
    const c=document.querySelector('.reading > canvas')
    const ctx=c.getContext('2d')
    const width=c.width-48*c.width/c.clientWidth
    return Array.from({length:count},(_,i)=>ctx.getImageData((c.width-width)/2+(i+.5)*width/count,c.height/2,1,1).data[3]).every(a=>a===255)
  },pages)
  // The overview now fills every pixel immediately. Count the actual
  // post-trim detail requests instead of using opacity as their completion.
  for(let i=0;i<100 && calls.length<loaded+pages;i++)await delay(30)
  assert.equal(calls.length,loaded+pages,'once per page after trimming the detail cache')
  const overview=calls.length
  await delay(350)
  assert.equal(calls.length,overview,'fitting all pages must also stop fetching')
  await page.evaluate(()=>{
    const canvas=document.querySelector('.reading > canvas')
    for (let i=0;i<80;i++) {
      canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?-60:60,ctrlKey:i%4<2,
        clientX:100,clientY:120,cancelable:true}))
    }
  })
  await delay(600)
  assert(calls.length-overview<=pages,'one burst of wheel events must not fetch intermediate views')
  assert(await visible(),'the final view is painted after a burst of wheel events')
  console.log('OK  IIIF 目録のミニマップ描画完了と再取得の停止',loaded)
}
