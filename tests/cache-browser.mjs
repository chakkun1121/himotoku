import { testCachedMotion } from './browser/cache-motion.mjs'
import assert from 'node:assert/strict'

export async function testCache(page,url){
  async function untilStored(check,value){
    for(let i=0;i<100;i++){
      if(await page.evaluate(check,value))return
      await new Promise(resolve=>setTimeout(resolve,75))
    }
    assert.fail('履歴またはタイルの保存が完了しませんでした')
  }
  await page.goto(url)
  await page.evaluate(async()=>{
    const {mount}=await import('/packages/ui/index.ts')
    const {BrowserFallbackAdapter}=await import('/src/adapters/browser.ts')
    const {database}=await import('/packages/ui/preview-cache.ts')
    const db=await database()
    window.records=store=>new Promise(resolve=>{
      const read=db.transaction(store).objectStore(store).getAll()
      read.onsuccess=()=>resolve(read.result)
    })
    const canvas=document.createElement('canvas')
    canvas.width=4096
    canvas.height=256
    const ctx=canvas.getContext('2d')
    const backend=new BrowserFallbackAdapter()
    const samples=new Map()
    backend.onDrop=open=>{
      window.picture=async(name,color,block=false)=>{
        ctx.fillStyle=color
        ctx.fillRect(0,0,4096,256)
        if(!samples.has(color))samples.set(color,await new Promise(resolve=>canvas.toBlob(resolve)))
        const data=samples.get(color)
        const file=new File([data],name+'.png',{type:'image/png'})
        const gate=block?new Promise(resolve=>window.resume=resolve):Promise.resolve()
        return open(async()=>{
          const result=await backend.open(file)
          await gate
          return result
        })
      }
      return ()=>{}
    }
    mount(document.querySelector('main'),backend)
  })
  await page.evaluate(()=>picture('a','red'))
  await untilStored(async()=> (await records('tiles')).length===1)
  await testCachedMotion(page)
  await page.evaluate(()=>{void picture('alias','red',true)})
  await page.waitForSelector('.cached-loading .loading:visible')
  const box=await page.locator('.loading').boundingBox()
  assert.ok(box.x<50 && box.y<50)
  await page.keyboard.press('Equal')
  await page.keyboard.press('ArrowLeft')
  await page.evaluate(()=>resume())
  await page.waitForSelector('.cached-loading',{state:'detached'})
  const progress=parseFloat(await page.locator('output').first().textContent())
  const expected=await page.locator('main > canvas').first().evaluate(canvas=>{
    const {clientWidth:w,clientHeight:h}=canvas
    // Zooming 1.25x around the centre moves the right edge by .125w.
    // One arrow then advances .65w along this 16:1 scroll.
    return 100*(.125+.65)*w/(16*h*1.25-w)
  })
  assert.ok(Math.abs(progress-expected)<.06,JSON.stringify({progress,expected}))
  await untilStored(async()=> (await records('images')).filter(i=>i.thumb).length===2)
  assert.equal(await page.evaluate(async()=> (await records('tiles')).length),1)
  for(const color of ['blue','green','purple']){
    await page.evaluate(color=>picture(color,color),color)
    await untilStored(async color=>{
      const image=(await records('images')).find(i=>i.name===color+'.png')
      return image?.thumb && (await records('tiles')).some(t=>t.digest===image.digest)
    },color)
  }
  assert.equal(await page.evaluate(async()=> (await records('tiles')).length),3)
  assert.equal(await page.evaluate(async()=> (await records('parts')).length),24)
  await page.evaluate(()=>document.querySelector('.settings').click())
  await page.locator('.clear-cache').click()
  await page.waitForFunction(()=>document.querySelector('.cache-status').textContent.startsWith('消去しました'))
  assert.deepEqual(await page.evaluate(async()=>[(await records('tiles')).length,(await records('images')).filter(i=>i.thumb).length]),[0,5])
  assert.equal(await page.evaluate(async()=> (await records('parts')).length),0)
  console.log('OK  別名の画像の再利用、読み込み中の移動と拡大、3件の上限、履歴を残す消去')
}
