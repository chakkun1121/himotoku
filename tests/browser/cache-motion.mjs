import assert from 'node:assert/strict'

export async function testCachedMotion(page) {
  const motion=await page.evaluate(async()=>{
    const {readTiles}=await import('/packages/ui/preview-cache.ts')
    const {TilePainter}=await import('/packages/ui/tiles.ts')
    const [row]=await records('tiles')
    const reads=[]
    const get=IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get=function(key){
      if(this.name==='parts')reads.push(key[1])
      return get.call(this,key)
    }
    try{
      const backdrop=await readTiles(row.digest)
      const painter=new TilePainter(()=>{},()=>{})
      painter.setPreview(backdrop)
      const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
      ctx.canvas.width=512;ctx.canvas.height=32
      const image={digest:row.digest,naturalWidth:4096,naturalHeight:256,tile:()=>new Promise(()=>{})}
      const draw=(scale,x)=>{
        ctx.resetTransform()
        ctx.clearRect(0,0,512,32)
        ctx.setTransform(scale,0,0,scale,-x,0)
        painter.beginFrame()
        painter.paint(ctx,image)
        painter.endFrame()
        const data=ctx.getImageData(0,0,512,32).data
        return data.every((n,i)=>i%4!==3 || (n===255 && data[i-3]>220))
      }
      let solid=draw(.125,0)
      await new Promise(requestAnimationFrame)
      const initial=reads.length
      for(const x of [0,3584,1024,3072,0,2048]){
        solid=draw(1,x) && solid
        await new Promise(requestAnimationFrame)
      }
      for(let i=0;i<15&&!reads.length;i++)await new Promise(requestAnimationFrame)
      const visibleOnly=reads.length>0 && reads.every(i=>[0,7,2,6,4].includes(i))
      painter.trim()
      solid=draw(.125,0)&&solid
      painter.dispose()
      return {solid,initial,visibleOnly,base:row.low.length,parts:row.regions.length}
    }finally{IDBObjectStore.prototype.get=get}
  })
  assert.deepEqual(motion,{solid:true,initial:0,visibleOnly:true,base:2,parts:8})
  console.log('OK  原寸の応答を止めて往復しても全画素が表示され、拡大先だけ中解像度を取得')
}
