import assert from 'node:assert/strict'
import { createServer } from 'vite'

// Exercise the desktop-only controls in Chrome without a native file dialog.
export async function testAlignment(page) {
  const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,hmr:false}})
  await server.listen()
  try {
    const url=server.resolvedUrls.local[0]
    await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<main></main>'}))
    await page.goto(url)
    await page.evaluate(async()=>{
      const {mount}=await import('/packages/ui/index.ts')
      const {join}=await import('/packages/core/edit.ts')
      const {Gallery}=await import('/packages/core/index.ts')
      localStorage.setItem('himotoku:minimap','1')
      const calls=window.calls={started:0,cancelled:0,tiles:0}
      const pages=Array.from({length:18},(_,index)=>({
        naturalWidth:256,naturalHeight:256,source:{id:1,index},
        async tile(r) {
          calls.tiles++
          const c=document.createElement('canvas')
          c.width=r.w
          c.height=r.h
          c.getContext('2d').fillRect(0,0,r.w,r.h)
          return c
        }
      }))
      const gallery=new Gallery(pages.map((_,i)=>String(i)),async i=>pages[i])
      mount(document.querySelector('main'),{
        launchImage:()=>gallery.at(0),
        async join(_,options) {
          if (options) {
            calls.started++
            options.progress(5)
            if (calls.started===1) {
              await new Promise(resolve=>options.signal.addEventListener('abort',resolve))
              calls.cancelled++
              return
            }
          }
          return join(pages)
        }
      })
    })
    const click=selector=>page.locator(selector).click()
    const show=async()=>{await click('.combine');await click('.align')}
    await show()
    assert.match(await page.locator('.alignStatus').textContent(),/18枚/)
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(()=>calls.started),0)
    await show()
    await click('.alignStart')
    assert.match(await page.locator('.alignStatus').textContent(),/5／18枚/)
    await click('.alignCancel')
    assert.equal(await page.evaluate(()=>calls.cancelled),1)
    assert(await page.locator('.separate').evaluate(el=>el.hidden))
    await show()
    await click('.alignStart')
    await page.waitForFunction(()=>{
      const c=document.querySelector('.minimap canvas')
      const ctx=c.getContext('2d')
      return Array.from({length:18},(_,i)=>ctx.getImageData(c.width*(i+.5)/18,c.height/2,1,1).data[3]).every(Boolean)
    })
    const n=await page.evaluate(()=>calls.tiles)
    await page.evaluate(()=>window.dispatchEvent(new Event('himotoku-trim')))
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(()=>calls.tiles),n)
    await click('.combine')
    await click('.plain')
    assert.equal(await page.evaluate(()=>calls.started),2)
    const alphas=await page.evaluate(async()=>{
      const {TilePainter}=await import('/packages/ui/tiles.ts')
      const surface=document.createElement('canvas')
      surface.width=surface.height=128
      const ctx=surface.getContext('2d')
      const painter=new TilePainter(()=>{},()=>{})
      const image={naturalWidth:512,naturalHeight:512,async tile(r) {
        const tile=document.createElement('canvas')
        tile.width=r.w
        tile.height=r.h
        tile.getContext('2d').fillRect(0,0,r.w,r.h)
        return tile
      }}
      const paint=scale=>{
        ctx.resetTransform()
        ctx.clearRect(0,0,128,128)
        ctx.scale(scale,scale)
        painter.beginFrame()
        painter.paint(ctx,image)
        painter.endFrame()
        return ctx.getImageData(32,32,1,1).data[3]
      }
      paint(.5)
      await new Promise(requestAnimationFrame)
      const up=paint(1)
      await new Promise(requestAnimationFrame)
      paint(1)
      painter.trim()
      const down=paint(.25)
      painter.dispose()
      return [up,down]
    })
    assert.deepEqual(alphas,[255,255],'visible pixels survive both zoom directions')
    console.log('OK  重なり補正の確認・進捗・中止と連結18枚のミニマップ')
  } finally {
    await server.close()
  }
}
