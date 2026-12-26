import { scanlines } from '../../packages/core/scanlines'
import { Tiles, type Job } from './png-tiles'

async function pngTransform(file:Blob){
  for(let i=8;i+12<=file.size;){
    const header=new DataView(await file.slice(i,i+8).arrayBuffer())
    const size=header.getUint32(0),type=header.getUint32(4)
    if(type===0x49444154 || type===0x49454e44)break
    if(type===0x69434350){
      const name=new Uint8Array(await file.slice(i+8,i+88).arrayBuffer()).indexOf(0)
      if(name<1||size>8<<20)throw Error('ICC プロファイルが不正です')
      const stream=file.slice(i+10+name,i+8+size).stream().pipeThrough(new DecompressionStream('deflate'))
      const reader=stream.getReader()
      const bytes=new Uint8Array(8<<20)
      let n=0
      for(;;){
        const {value,done}=await reader.read()
        if(done)break
        bytes.set(value,n)
        n+=value.length
      }
      return (await import('../../packages/archive')).transform(bytes.subarray(0,n))
    }
    i+=size+12
  }
}
async function build(job:Job){
  const correct=await pngTransform(job.file)
  const {width,height,channels,budget}=job
  const tw=512
  // Keep each band bounded even for scans several hundred thousand pixels across.
  const th=Math.max(2,Math.min(256,2**Math.floor(Math.log2(Math.min(16<<20,budget/3)/(width*4)))))
  const tiles=new Tiles(job)
  const canvas=new OffscreenCanvas(tw,th)
  const ctx=canvas.getContext('2d')!
  let strip:ImageData[]=[]
  let y=0,percent=-1
  const progress=(value:number)=>{
    if(value!==percent){percent=value;postMessage({percent})}
  }
  try {
    for await(const row of scanlines(job.file,job)){
      if(y%th===0) {
        strip=Array.from({length:Math.ceil(width/tw)},(_,i)=>
          new ImageData(Math.min(tw,width-i*tw),Math.min(th,height-y)))
      }
      for(let i=0;i<strip.length;i++){
        const target=strip[i]
        let p=y%th*target.width*4
        if(channels===4)target.data.set(row.subarray(i*tw*4,(i*tw+target.width)*4),p)
        else for(let x=0;x<target.width;x++){
          const src=(i*tw+x)*3
          target.data[p++]=row[src]
          target.data[p++]=row[src+1]
          target.data[p++]=row[src+2]
          target.data[p++]=255
        }
      }
      ++y
      if(y%th===0 || y===height){
        for(let i=0;i<strip.length;i++){
          canvas.width=strip[i].width;canvas.height=strip[i].height
          correct?.(strip[i].data)
          ctx.putImageData(strip[i],0,0)
          await tiles.set([1,i,Math.floor((y-1)/th)].join('/'),await canvas.convertToBlob())
        }
        strip=[]
        progress(Math.floor(y*80/height))
      }
    }
    let step=1
    while(width>tw*step || height>th*step) {
      step*=2
      const w=Math.ceil(width/step),h=Math.ceil(height/step)
      for(let j=0;j*th<h;j++) for(let i=0;i*tw<w;i++){
        canvas.width=Math.min(tw,w-i*tw);canvas.height=Math.min(th,h-j*th)
        for(let dy=0;dy<2;dy++) for(let dx=0;dx<2;dx++){
          const blob=tiles.get([step/2,2*i+dx,2*j+dy].join('/'))
          if(!blob) continue
          const bitmap=await createImageBitmap(blob)
          ctx.drawImage(bitmap,dx*tw/2,dy*th/2,Math.ceil(bitmap.width/2),Math.ceil(bitmap.height/2))
          bitmap.close()
        }
        await tiles.set([step,i,j].join('/'),await canvas.convertToBlob())
      }
      progress(Math.floor(100-20/step))
    }
    postMessage({tiles:tiles.entries,step,tw,th,storage:await tiles.snapshot()})
  } finally { tiles.close() }
}
self.onmessage=event=>build(event.data).catch(error=>postMessage({error:String(error)}))
