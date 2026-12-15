import { scanlines } from '../../packages/core/scanlines'

type Job = {file:Blob,width:number,height:number,channels:number}
const size=256
async function build(job:Job){
  const {width,height,channels}=job
  const tiles = new Map<string,Blob>()
  const canvas=new OffscreenCanvas(size,size)
  const ctx=canvas.getContext('2d')!
  // Build one tile row at a time and retain only compressed blobs.
  let strip:ImageData[]=[]
  let y=0
  for await(const row of scanlines(job.file,job)){
    if(y%size===0) {
      strip=Array.from({length:Math.ceil(width/size)},(_,i)=>
        new ImageData(Math.min(size,width-i*size),Math.min(size,height-y)))
    }
    for(let i=0;i<strip.length;i++){
      const target=strip[i]
      let p=y%size*target.width*4
      for(let x=0;x<target.width;x++){
        const src=(i*size+x)*channels
        target.data[p++]=row[src]
        target.data[p++]=row[src+1]
        target.data[p++]=row[src+2]
        target.data[p++]=channels===4?row[src+3]:255
      }
    }
    ++y
    if(y%size===0 || y===height){
      for(let i=0;i<strip.length;i++){
        canvas.width=strip[i].width;canvas.height=strip[i].height
        ctx.putImageData(strip[i],0,0)
        tiles.set([1,i,Math.floor((y-1)/size)].join('/'),await canvas.convertToBlob())
      }
      postMessage({percent:Math.floor(y*80/height)})
    }
  }
  let step=1
  while(Math.max(width,height)>size*step) {
    step*=2
    const w=Math.ceil(width/step),h=Math.ceil(height/step)
    for(let j=0;j*size<h;j++) for(let i=0;i*size<w;i++){
      canvas.width=Math.min(size,w-i*size);canvas.height=Math.min(size,h-j*size)
      for(let dy=0;dy<2;dy++) for(let dx=0;dx<2;dx++){
        const blob=tiles.get([step/2,2*i+dx,2*j+dy].join('/'))
        if(!blob) continue
        const bitmap=await createImageBitmap(blob)
        ctx.drawImage(bitmap,dx*size/2,dy*size/2,Math.ceil(bitmap.width/2),Math.ceil(bitmap.height/2))
        bitmap.close()
      }
      tiles.set([step,i,j].join('/'),await canvas.convertToBlob())
    }
    postMessage({percent:Math.floor(100-20/step)})
  }
  postMessage({tiles,step})
}
self.onmessage=event=>build(event.data).catch(error=>postMessage({error:String(error)}))
