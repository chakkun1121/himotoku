import assert from 'node:assert/strict'

export async function testTileDrawing(page) {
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
}
