import assert from 'node:assert/strict'

export async function testTileBudget(page) {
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
}
