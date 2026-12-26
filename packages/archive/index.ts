import url from './archive.wasm?url'
import type {OpenedImage} from '../core'
import type { Tags } from './image-tags'
export { tagged, archiveImage, type Tags } from './image-tags'

type Codec={
  memory:WebAssembly.Memory
  _initialize():void
  buffer(size:number):number
  output():number
  profile():boolean
  convert():boolean
  metadata(w:number,h:number):number
}

async function create(){
  const bytes=await (await fetch(url)).arrayBuffer()
  const {instance}=await WebAssembly.instantiate(bytes,{wasi_snapshot_preview1:{
    random_get:(ptr:number,n:number)=>{crypto.getRandomValues(new Uint8Array(m.memory.buffer,ptr,n));return 0},
    environ_get:()=>0,
    environ_sizes_get:(a:number,b:number)=>{
      const view=new DataView(m.memory.buffer)
      view.setUint32(a,0,true)
      view.setUint32(b,0,true)
      return 0
    },
    clock_time_get:(_:number,_precision:bigint,p:number)=>{
      new DataView(m.memory.buffer).setBigUint64(p,BigInt(Date.now())*1000000n,true)
      return 0
    },
    fd_write:()=>8,proc_exit:()=>{throw Error('色変換を終了しました')}
  }})
  const m=instance.exports as unknown as Codec
  m._initialize()
  function put(data:Uint8Array|Uint8ClampedArray){
    const ptr=m.buffer(data.length)
    new Uint8Array(m.memory.buffer,ptr,data.length).set(data)
  }
  function read(size:number){
    if(!size)throw Error('メタデータを書き込めません')
    return new Uint8Array(m.memory.buffer,m.output(),size)
  }
  return {m,put,read}
}

export async function transform(profile:Uint8Array){
  const {m,put,read}=await create()
  put(profile)
  if(!m.profile())throw Error('ICC プロファイルが不正です')
  return (pixels:Uint8ClampedArray|Uint8Array)=>{
    for(let i=0;i<pixels.length;i+=1<<20){
      const part=pixels.subarray(i,i+(1<<20))
      put(part)
      if(!m.convert())throw Error('ICC 色変換ができません')
      part.set(read(part.length))
    }
  }
}

export async function exportTags(input:OpenedImage,w:number,h:number):Promise<Tags>{
  const {m,put,read}=await create()
  const icc=read(m.metadata(0,0)).slice()
  const header=await input.image.metadataHeader?.() ??
    (input.file?new Uint8Array(await input.file.slice(0,8<<20).arrayBuffer()):new Uint8Array())
  put(header)
  return {icc,exif:read(m.metadata(w,h)).slice()}
}
