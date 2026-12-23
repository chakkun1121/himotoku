import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'

export async function testIIIF(page,origin) {
  await page.goto(origin+'/app/')
  await page.evaluate(()=>localStorage.setItem('himotoku:minimap','1'))
  await page.reload()
  const tile = Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=256
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#176535'
    ctx.fillRect(0,0,256,256)
    return canvas.toDataURL().split(',')[1]
  }),'base64')
  const pages=18
  const base='https://iiif.example.org/'
  const calls=[]
  let manifests=0
  let hold=false
  await page.route(base+'**',async route=>{
    const path=route.request().url().slice(base.length)
    const headers={'access-control-allow-origin':'*'}
    if (path==='manifest.json') {
      manifests++
      const items=Array.from({length:pages},(_,i)=>({width:256,height:256,
        items:[{items:[{body:{width:256,height:256,service:[{id:base+i}]}}]}]}))
      return route.fulfill({headers,json:{items,label:{ja:['試験絵巻']},
        requiredStatement:{value:{ja:['<b>試験資料館</b>']}},rights:base+'rights'}})
    }
    if (path.endsWith('/info.json'))
      return route.fulfill({headers,json:{width:256,height:256,tiles:[{width:256,scaleFactors:[1]}]}})
    calls.push(path)
    if (hold) await delay(400)
    return route.fulfill({headers,body:tile,contentType:'image/png'})
  })
  await page.addInitScript(()=>{
    const click=HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click=function(){
      if(['himotoku:','himotoku-beta:'].includes(this.protocol)){
        window.appRequest=this.href
        return
      }
      return click.call(this)
    }
  })
  const source=base+'manifest.json'
  const editions=[['app','himotoku'],['app-beta','himotoku-beta']]
  const query=path=>origin+'/'+path+'/?keep=yes&iiif='+encodeURIComponent(source)+'#here'
  const checkLaunch=async scheme=>{
    await page.waitForFunction(()=>!!window.appRequest)
    const request=new URL(await page.evaluate(()=>window.appRequest))
    assert.equal(request.protocol,scheme+':')
    assert.equal(request.searchParams.get('iiif'),source)
  }
  for(const [path,scheme] of editions){
    await page.goto(query(path))
    await page.waitForSelector('.app-choice[open]')
    assert.equal(page.url(),origin+'/'+path+'/?keep=yes#here')
    await page.waitForSelector('.app-choice[open]')
    assert.equal(await page.evaluate(()=>window.appRequest),undefined)
    await page.locator('.app-choice .launch-app').click()
    await checkLaunch(scheme)
    assert.equal(manifests,0)
  }
  for(const [path,scheme] of editions){
    const before=manifests
    await page.goto(query(path))
    await checkLaunch(scheme)
    await page.waitForSelector('.app-choice[open]')
    assert.equal(manifests,before)
    await page.locator('.app-choice .stay-web').click()
    await page.waitForSelector('.reading')
    assert.equal(manifests,before+1)
    await page.goto(query(path))
    await page.waitForSelector('.app-choice[open]')
    assert.equal(await page.evaluate(()=>window.appRequest),undefined)
    await page.locator('.app-choice .stay-web').click()
    await page.waitForSelector('.reading')
    await page.locator('nav .open').click()
    await page.locator('.native-open').click()
    await checkLaunch(scheme)
    await page.goto(origin+'/'+path+'/')
    await page.locator('nav .settings').click()
    assert(await page.locator('.prefer-app').isChecked())
    await page.locator('.prefer-app').uncheck()
    assert.equal(await page.evaluate(()=>window.appRequest),undefined)
  }
  await page.goto(origin+'/app/?iiif=javascript%3Aalert%281%29')
  await page.waitForFunction(()=>!location.search)
  assert.equal(page.url(),origin+'/app/')
  await page.reload()
  calls.length=0
  console.log('OK  IIIFの自動読込・クエリの除去・通常版とベータ版のアプリ起動先')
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
  const visible=()=>page.evaluate(()=>{
    const c=document.querySelector('.reading > canvas')
    return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]===255
  })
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
  hold=true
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
  hold=false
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

  await page.route('https://dl.ndl.go.jp/api/iiif/2541003/manifest.json',route=>route.fulfill({
    headers:{'access-control-allow-origin':'*'},json:{
      label:'百鬼夜行絵巻',attribution:'国立国会図書館 National Diet Library, JAPAN',
      sequences:[{canvases:Array.from({length:32},(_,i)=>({images:[{resource:{
        '@id':base+i+'/full/full/0/default.jpg',width:6713,height:8165,
        service:{'@id':base+i,profile:'http://iiif.io/api/image/2/level1.json'}
      }}]}))}]
    }
  }))
  await page.goto(origin+'/app/')
  await page.locator('.cover .open').click()
  await page.locator('.open-panel .remote').click()
  await page.locator('.ndl-example').click()
  await credit.waitFor()
  assert.equal(await credit.textContent(),'百鬼夜行絵巻出典　国立国会図書館')
  await page.waitForFunction(()=>document.querySelector('output').textContent==='49.0%')
  await credit.click()
  assert((await page.locator('.image-details .tag-list').textContent()).includes('146679 × 8453 px'))
  await page.locator('.image-details header button').click()
  await page.keyboard.press('Home')
  await page.waitForFunction(()=>document.querySelector('output').textContent==='0.0%')
  console.log('OK  IIIF の出典表示と国立国会図書館の例')
}
