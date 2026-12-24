import {testFastPan} from "./pan-browser.mjs"
import { testCache } from './cache-browser.mjs'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

// Exercise the desktop-only controls in Chrome without a native file dialog.
export async function testAlignment(page) {
  const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,hmr:false}})
  await server.listen()
  try {
    const url=server.resolvedUrls.local[0]
    await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<main></main>'}))
    await testCache(page,url)
    await testFastPan(page,url)
    await page.goto(url)
    await page.evaluate(async()=>{
      const {mount}=await import('/packages/ui/index.ts')
      const {join}=await import('/packages/core/edit.ts')
      const {Gallery}=await import('/packages/core/index.ts')
      localStorage.setItem('himotoku:minimap','1')
      const calls=window.calls={started:0,cancelled:0,tiles:0,fit:0}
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
        async fitWindow(){calls.fit++},
        async imageInfo({index}){ return {path:'/画像/'+index+'.jpg',size:1024,modified:null} },
        async metadataHeader(){
          return Uint8Array.of(73,73,42,0,8,0,0,0,1,0,14,1,2,0,7,0,0,0,26,0,0,0,0,0,0,0,147,250,150,123,140,234,0)
        },
        async imageTags(){
          return {
            ...Object.fromEntries(Array.from({length:1200},(_,i)=>['Archive:Tag'+i,'資料番号 '+i])),
            'IFD0:ImageDescription':'????','IPTC:Credit':'<img src=x>','XMP:Rights':{ja:'公開可'},
            'IFD1:ThumbnailImage':'(Binary data 123 bytes, use -b option to extract)'
          }
        },
        saveOnApply:true,
        async save(image,area){
          const first=image.layers[0]
          calls.saved={area,positions:image.layers.map(l=>[l.x-first.x,l.y-first.y])}
          return true
        },
        async trim(){return {x:60,y:12,w:4000,h:200,angle:-2.25}},
        async join(_,options,order) {
          if (options?.pair!==undefined) {
            calls.pair=options.pair
            options.progress(2)
            return join(options.pair.map(i=>pages[i]),[[13,-2]])
          }
          if (options) {
            calls.started++
            options.progress(5)
            if (calls.started===1) {
              await new Promise(resolve=>options.signal.addEventListener('abort',resolve))
              calls.cancelled++
              return
            }
          }
          return join(order.map(i=>pages[i]))
        }
      })
    })
    const click=selector=>page.locator(selector).click()
    await click('.next')
    await page.waitForFunction(()=>!document.querySelector('.prev').disabled)
    await page.keyboard.press('Control+s')
    await page.locator('.saving-panel').waitFor({state:'visible'})
    for(const [format,quality] of [['PNG',false],['WEBP',true],['JPG',true],['TIFF',false],['JP2',false],['J2K',false],['JXL',false],['BMP',false],['BigTIFF',false]]){
      await click('.format')
      await click('.format-picker button[value="'+(format==='BigTIFF'?'btf':format.toLowerCase())+'"]')
      assert.equal(await page.locator('.format').textContent(),format)
      assert.equal(await page.locator('.quality').isVisible(),quality)
      if(format==='JP2'||format==='J2K'||format==='JXL'){
        assert.equal(await page.locator('.jp2Mode').textContent(),'可逆')
        await click('.jp2Mode')
        assert(await page.locator('.quality').isVisible())
        await click('.jp2Mode')
      }
    }
    await page.keyboard.press('Escape')
    console.log('OK  デスクトップ版のPNG・TIFFは品質設定なし、JPEG 2000・JPEG XL は非可逆のときだけ品質を表示')
    await click('.imageInfo')
    await page.waitForFunction(()=>document.querySelector('.image-details').textContent.includes('/画像/1.jpg'))
    await page.waitForFunction(()=>document.querySelector('.tag-list').textContent.includes('Tag1199'))
    const dialog=page.locator('.image-details')
    assert.match(await dialog.textContent(),/日本語/)
    assert.match(await dialog.textContent(),/公開可/)
    assert.equal(await dialog.locator('img').count(),0)
    assert.doesNotMatch(await dialog.textContent(),/ThumbnailImage/)
    const search=dialog.locator('input')
    await search.fill('資料番号 1199')
    assert.equal(await dialog.locator('dt').textContent(),'Tag1199')
    await search.fill('説明')
    await dialog.locator('.code').selectOption('utf-8')
    assert.notEqual(await dialog.locator('dd').textContent(),'日本語')
    await dialog.locator('.code').selectOption('shift_jis')
    assert.equal(await dialog.locator('dd').textContent(),'日本語')
    await click('.image-details button')
    await click('.prev')
    await page.waitForFunction(()=>document.querySelector('.prev').disabled)
    await page.keyboard.press('ArrowLeft')
    await page.waitForFunction(()=>!document.querySelector('.prev').disabled)
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(()=>document.querySelector('.prev').disabled)
    assert.equal(await page.evaluate(()=>calls.fit),1)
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
    await click('.imageInfo')
    await page.locator('.source-file').selectOption('3')
    await page.waitForFunction(()=>document.querySelector('.image-details').textContent.includes('/画像/3.jpg'))
    await click('.image-details button')
    console.log('OK  タグ1200件・Shift-JISとUTF-8の切替・値検索・連結元の画像情報')
    await click('.combine')
    await click('.exclude')
    assert(await page.locator('.trash').isDisabled())
    await page.locator('.joinFiles button').nth(1).click()
    assert.match(await page.locator('.excludeStatus').textContent(),/残り17枚/)
    await click('.trash')
    await click('.combine')
    await click('.editing')
    assert(!await page.locator('.exclude').isVisible())
    await click('.seamToggle')
    await page.locator('.pair').fill('1')
    await page.locator('.pair').blur()
    await click('.autoPair')
    await click('.alignStart')
    await page.waitForFunction(()=>document.querySelector('.overlap').value==='13')
    assert.deepEqual(await page.evaluate(()=>calls.pair),[0,2])
    await click('.cancelEdit')
    await click('.cancelEdit')
    await click('.combine')
    await click('.separate')
    await click('.combine')
    await click('.exclude')
    await page.locator('.joinFiles button').nth(1).click()
    await click('.trash')
    await click('.plain')
    await click('.imageInfo')
    assert.equal(await page.locator('.source-file option').count(),18)
    await click('.image-details button')
    await click('.combine')
    await click('.separate')
    await click('.combine')
    await click('.plain')
    await click('.editing')
    await click('.seamToggle')
    assert(await page.locator('.pickSeam').isVisible())
    assert(!await page.locator('.overlap').isVisible())
    const overview=await page.locator('main > canvas').first().boundingBox()
    const midX=overview.x+overview.width/2,midY=overview.y+overview.height/2
    const sheetHeight=()=>page.evaluate(()=>{
      const c=document.querySelector('main > canvas')
      const data=c.getContext('2d').getImageData(Math.floor(c.width*.46),0,1,c.height).data
      return data.filter((a,i)=>i%4===3&&a>0).length/c.height
    })
    await page.mouse.move(midX,midY)
    await page.mouse.down()
    await page.mouse.move(midX+30,midY)
    await page.mouse.up()
    assert(await page.locator('.pickSeam').isVisible())
    const fitHeight=await sheetHeight()
    await page.mouse.move(midX,midY)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0,-400)
    await page.keyboard.up('Control')
    await page.waitForTimeout(250)
    const zoomed=await sheetHeight()
    assert(zoomed>fitHeight*1.3)
    await page.mouse.click(midX,midY)
    assert.equal(await page.locator('.pair').inputValue(),'9')
    await page.waitForTimeout(250)
    assert(Math.abs(await sheetHeight()-zoomed)<.01)
    await click('.cancelEdit')
    await click('.seamToggle')
    await page.waitForTimeout(200)
    await page.mouse.click(overview.x+overview.width-24-(overview.width-48)/18,overview.y+overview.height/2)
    assert.equal(await page.locator('.pair').inputValue(),'1')
    await click('.pairLeft')
    await page.waitForFunction(()=>{
      const c=document.querySelector('main > canvas'),ctx=c.getContext('2d')
      const pixel=x=>ctx.getImageData(c.width*x,c.height/2,1,1).data
      const left=pixel(.4),right=pixel(.6)
      return Math.abs(left[3]-128)<=1 && right[3]===255 && Math.abs(right[0]-46)<=1
    })
    await click('.autoPair')
    await click('.alignStart')
    await page.waitForFunction(()=>document.querySelector('.overlap').value==='13')
    assert.deepEqual(await page.evaluate(()=>calls.pair),[1,2])
    assert.equal(await page.locator('.offset').inputValue(),'-2')
    await click('.cancelEdit')
    await click('.seamToggle')
    await page.locator('.pair').fill('2')
    await page.locator('.pair').blur()
    assert.equal(await page.locator('.overlap').inputValue(),'0')
    assert.equal(await page.locator('.pair').inputValue(),'2')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Shift+ArrowUp')
    assert.equal(await page.locator('.overlap').inputValue(),'1')
    assert.equal(await page.locator('.offset').inputValue(),'-10')
    await click('.pairReset')
    const rect=await page.locator('main > canvas').first().boundingBox()
    const x=rect.x+rect.width*.25,y=rect.y+rect.height*.45
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+20,y)
    await page.mouse.up()
    assert.ok(Number(await page.locator('.overlap').inputValue())>0)
    await click('.pairReset')
    await page.keyboard.press('Shift+ArrowRight')
    await page.keyboard.press('ArrowDown')
    await click('.cut')
    await click('.saveEdit')
    await click('.all')
    const saved=await page.evaluate(()=>calls.saved)
    assert.deepEqual(saved.positions,Array.from({length:18},(_,i)=>i<2?[i===0?0:-256,0]:[-256*i+10,1]))
    assert.deepEqual(saved.area,{x:0,y:0,w:4598,h:257,angle:0})
    await click('.editing')
    await click('.crop')
    await click('.ratio')
    await click('.ratio-picker button[value="4:5"]')
    await click('.trim')
    await page.locator('.cropDegrees').waitFor({state:'visible'})
    assert.equal(await page.locator('.ratio').getAttribute('value'),'')
    assert.equal(await page.locator('.cropDegrees').inputValue(),'-2.25')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.cut').isDisabled(),true)
    await click('.trim')
    await click('.cut')
    await click('.saveEdit')
    await click('.all')
    assert.deepEqual(await page.evaluate(()=>calls.saved.area),{x:60,y:12,w:4000,h:200,angle:-2.25})
    console.log('OK  継ぎ目の選択・ドラッグ・キー微調整・左側一括移動・検出枠の取消と保存')
    const stationary=await page.evaluate(async()=>{
      const {seamTool,seamTools}=await import('/packages/ui/seam-tool.ts')
      const {join,original}=await import('/packages/core/edit.ts')
      const {Viewport}=await import('/packages/core/index.ts')
      const root=document.createElement('div')
      root.innerHTML=seamTools
      const pages=Array.from({length:3},()=>({naturalWidth:300,naturalHeight:200}))
      for(const zoom of [.25,1,2.5]){
        let image=join(pages),edit=original(image)
        const v=new Viewport(900,400,4.5,0)
        v.zoom=zoom
        const tool=seamTool(root,()=>({image,edit,v}),(i,e)=>{image=i;edit=e},()=>{})
        tool.start()
        if(tool.key('ArrowLeft'))return false
        const input=root.querySelector('.pair')
        input.value='1'
        input.dispatchEvent(new Event('change'))
        const positions=()=>image.layers.map(l=>[v.x+l.x*v.w/edit.w,v.y+l.y*v.h/edit.h])
        const old=positions()
        tool.key('Shift+ArrowRight')
        tool.key('ArrowUp')
        const moved=positions()
        for(let i=0;i<3;i++){
          const dx=moved[i][0]-old[i][0],dy=moved[i][1]-old[i][1]
          if(Math.abs(dx-(i?20*zoom:0))>.001 || Math.abs(dy+(i?2*zoom:0))>.001)return false
        }
      }
      return true
    })
    assert.ok(stationary,'fixed right side at low, normal and high zoom')
    const thumbnails=await page.evaluate(async()=>{
      const {recent}=await import('/packages/ui/recent.ts')
      const root=document.querySelector('main').cloneNode(true)
      const controller=new AbortController()
      const history=recent(root,{remember:async source=>String(source.index)},()=>{},()=>{},controller.signal,()=>undefined)
      for(const [index,color] of ['red','blue'].entries()){
        history.discardPending()
        history.remember({name:index+'.jpg',image:{source:{id:1,index},naturalWidth:4096,naturalHeight:2048,
          async tile({w,h}){
            await new Promise(resolve=>setTimeout(resolve,index?5:150))
            const canvas=document.createElement('canvas')
            canvas.width=w;canvas.height=h
            const ctx=canvas.getContext('2d')
            ctx.fillStyle=color
            ctx.fillRect(0,0,w,h)
            return canvas
          }
        }})
      }
      const colors=[]
      for(const title of ['0.jpg','1.jpg']){
        const img=()=>root.querySelector('.recent-preview [title="'+title+'"] img')
        for(let i=0;i<100&&!img();i++)await new Promise(resolve=>setTimeout(resolve,25))
        const image=img()
        await image.decode()
        const ctx=document.createElement('canvas').getContext('2d')
        ctx.drawImage(image,0,0,10,10)
        const pixels=ctx.getImageData(0,0,10,10).data
        colors.push([pixels[0]>pixels[2],pixels.every((v,i)=>i%4!==3||v===255)])
      }
      controller.abort()
      return colors
    })
    assert.deepEqual(thumbnails,[[true,true],[false,true]])
    console.log('OK  連続で開き、読み込みが逆順に終わっても履歴の画像と全画素が残る')
    const stitched=await page.evaluate(async()=>{
      const {TilePainter}=await import('/packages/ui/tiles.ts')
      const surface=document.createElement('canvas')
      surface.width=800
      surface.height=100
      const ctx=surface.getContext('2d')
      const painter=new TilePainter(()=>{},()=>{})
      const reads=[]
      const pages=Array.from({length:37},(_,index)=>({
        source:{id:3,index},naturalWidth:513+index,naturalHeight:200,
        async tile(r) {
          reads.push(index)
          const c=document.createElement('canvas')
          c.width=r.w
          c.height=r.h
          c.getContext('2d').fillRect(0,0,r.w,r.h)
          return c
        }
      }))
      function draw(){
        painter.beginFrame()
        let x=0
        for (const image of pages) {
          ctx.setTransform(.61,0,0,.61,x,0)
          painter.paint(ctx,image,true)
          x+=image.naturalWidth*.61
        }
        painter.endFrame()
      }
      for(let i=0;i<4;i++) {draw(); await new Promise(requestAnimationFrame)}
      const count=reads.length
      draw()
      const row=ctx.getImageData(0,50,800,1).data
      const solid=row.every((v,i)=>i%4!==3 || v===255)
      painter.dispose()
      return {solid,indices:[...new Set(reads)],stable:count===reads.length}
    })
    assert.deepEqual(stitched,{solid:true,indices:[0,1,2],stable:true})
    const huge=await page.evaluate(async()=>{
      const {TilePainter}=await import('/packages/ui/tiles.ts')
      const canvas=document.createElement('canvas')
      canvas.width=1280
      canvas.height=720
      const ctx=canvas.getContext('2d')
      const painter=new TilePainter(()=>{},()=>{})
      let pending=0,peak=0
      const image={source:{id:6,index:0},naturalWidth:245281,naturalHeight:7327,async tile(r){
        peak=Math.max(peak,++pending)
        await Promise.resolve()
        const tile=document.createElement('canvas')
        tile.width=r.w
        tile.height=r.h
        tile.getContext('2d').fillRect(0,0,r.w,r.h)
        pending--
        return tile
      }}
      painter.setBudget(160)
      const scale=canvas.height/image.naturalHeight
      for(let n=0;n<30;n++){
        ctx.setTransform(scale,0,0,scale,canvas.width-scale*image.naturalWidth,0)
        painter.beginFrame()
        painter.paint(ctx,image)
        painter.endFrame()
        if(painter.ready)break
        await new Promise(requestAnimationFrame)
      }
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
      const solid=pixels.every((v,i)=>i%4!==3||v===255)
      const direct=painter.buffer.width===0
      painter.dispose()
      return {solid,direct,peak}
    })
    assert.deepEqual(huge,{solid:true,direct:true,peak:2})
    console.log('OK  超大型の単体画像を中間キャンバスなしで描画・転送は同時二枚まで')
    const warm=await page.evaluate(async()=>{
      const {TilePainter}=await import('/packages/ui/tiles.ts')
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.canvas.width=ctx.canvas.height=512
      const reads=[]
      const image={naturalWidth:5120,naturalHeight:512,source:{id:4,index:0},async tile(r){
        reads.push(r.x)
        const c=document.createElement('canvas')
        c.width=c.height=512
        c.getContext('2d').fillRect(0,0,512,512)
        return c
      }}
      const painter=new TilePainter(()=>paint(0),()=>{})
      function paint(x) {
        ctx.setTransform(1,0,0,1,-x,0)
        ctx.clearRect(x,0,512,512)
        painter.beginFrame()
        painter.paint(ctx,image)
        painter.endFrame()
      }
      painter.setBudget(64)
      paint(0)
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const loaded=reads.slice()
      painter.trim()
      paint(512)
      const evicted=reads.length>loaded.length
      painter.dispose()
      return {loaded,evicted}
    })
    assert.deepEqual(warm,{loaded:[0,512,1024],evicted:true})
    const neighbours=await page.evaluate(async()=>{
      const {TilePainter}=await import('/packages/ui/tiles.ts')
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.canvas.width=ctx.canvas.height=512
      const reads=[]
      const image={naturalWidth:8192,naturalHeight:512,async tile(r){
        reads.push(r.x)
        const tile=document.createElement('canvas')
        tile.width=tile.height=512
        return tile
      }}
      const painter=new TilePainter(paint,()=>{})
      function paint(){
        ctx.setTransform(1,0,0,1,-2048,0)
        painter.beginFrame()
        painter.paint(ctx,image)
        painter.endFrame()
      }
      paint()
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
      const low=reads.slice()
      painter.setBudget(64)
      paint()
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
      painter.dispose()
      return {low,normal:reads.slice(0,3)}
    })
    assert.deepEqual(neighbours,{low:[2048],normal:[2048,1536,2560]})
    console.log('OK  空きメモリに応じて表示範囲の左右を近い順に先読み')
    const pan=await page.evaluate(async()=>{
      const {TilePainter}=await import('/packages/ui/tiles.ts')
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.canvas.width=1536
      ctx.canvas.height=1024
      const requests=[]
      const image={naturalWidth:245281,naturalHeight:7327,source:{id:7,index:0},async tile(r){
        requests.push(r)
        const tile=document.createElement('canvas')
        tile.width=r.w
        tile.height=r.h
        return tile
      }}
      const painter=new TilePainter(()=>{},()=>{})
      function paint(page){
        ctx.setTransform(.5,0,0,.5,-(20+page)*1536,0)
        painter.beginFrame()
        painter.paint(ctx,image)
        painter.endFrame()
        return painter.ready
      }
      painter.setBudget(384)
      for(let i=0;i<8&&!paint(0);i++)await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const initial=requests.length
      const hits=[1,2,3,4,-1,-2,-3,-4].map(paint)
      painter.setBudget(16)
      paint(0)
      await new Promise(requestAnimationFrame)
      const reduced=painter.cache.size
      painter.trim()
      const kept=painter.cache.size
      const cold=paint(1)
      painter.dispose()
      return {initial,hits,reduced,kept,cold,exact:requests.every(r=>r.step===2)}
    })
    assert.deepEqual(pan,{initial:54,hits:Array(8).fill(true),reduced:16,kept:6,cold:false,exact:true})
    console.log('OK  巨大画像の左右各4画面を同倍率で即時表示・予算縮小と解放通知で画面外を破棄')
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
