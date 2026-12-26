import assert from 'node:assert/strict'

export async function testTileMotion(page) {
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
}
