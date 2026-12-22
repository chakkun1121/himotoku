import { scanlines } from '../../packages/core/scanlines'

type Job = {file:Blob,width:number,height:number,channels:number,budget:number,cache:string}
type Location = [number, number]
type SyncFile = {
  read(bytes: Uint8Array, options:{at:number}): number
  write(bytes: Uint8Array, options:{at:number}): number
  close(): void
}

// Only the worker touches the synchronous OPFS handle. The viewer receives
// one file snapshot and an offset table instead of cloning all tile data.
class Tiles {
  entries=new Map<string,Blob|Location>()
  private handle?: SyncFile
  private file?: FileSystemFileHandle
  private used=0
  private end=0
  constructor(private job:Job) {}
  private async append(key:string,blob:Blob) {
    const bytes=new Uint8Array(await blob.arrayBuffer())
    if(this.handle!.write(bytes,{at:this.end})!==bytes.length) throw Error('保存容量不足です')
    this.entries.set(key,[this.end,bytes.length])
    this.end+=bytes.length
  }
  async set(key:string,blob:Blob) {
    if(!this.handle && this.used+blob.size>this.job.budget){
      if(!navigator.storage?.getDirectory) throw Error('大きな画像の一時保存に対応していません')
      const dir=await navigator.storage.getDirectory()
      this.file=await dir.getFileHandle(this.job.cache,{create:true})
      this.handle=await (this.file as FileSystemFileHandle & {createSyncAccessHandle():Promise<SyncFile>}).createSyncAccessHandle()
      for(const [id,value] of this.entries) if(value instanceof Blob) await this.append(id,value)
    }
    if(this.handle) await this.append(key,blob)
    else {this.entries.set(key,blob);this.used+=blob.size}
  }
  get(key:string) {
    const value=this.entries.get(key)
    if(!value || value instanceof Blob) return value
    const bytes=new Uint8Array(value[1])
    if(this.handle!.read(bytes,{at:value[0]})!==bytes.length) throw Error('一時ファイルを読み込めません')
    return new Blob([bytes],{type:'image/png'})
  }
  close(){ this.handle?.close(); this.handle=undefined }
  async snapshot(){ this.close();return this.file?.getFile() }
}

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
