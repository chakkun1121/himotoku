import url from './archive.wasm?url'
import type {OpenedImage} from '../core'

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

export type Tags={exif:Uint8Array,icc:Uint8Array}
export async function exportTags(input:OpenedImage,w:number,h:number):Promise<Tags>{
  const {m,put,read}=await create()
  const icc=read(m.metadata(0,0)).slice()
  const header=await input.image.metadataHeader?.() ??
    (input.file?new Uint8Array(await input.file.slice(0,8<<20).arrayBuffer()):new Uint8Array())
  put(header)
  return {icc,exif:read(m.metadata(w,h)).slice()}
}

function segment(marker:number,prefix:string,data:Uint8Array){
  const length=prefix.length+data.length+2
  if(length>65535)throw Error('JPEG に収まらないメタデータです。PNG を選んでください')
  const result=new Uint8Array(length+2)
  result.set([255,marker,length>>8,length&255])
  result.set(new TextEncoder().encode(prefix),4)
  result.set(data,4+prefix.length)
  return result
}

function chunk(id:string,data:Uint8Array){
  const bytes=new Uint8Array(8+data.length+data.length%2)
  bytes.set(new TextEncoder().encode(id))
  new DataView(bytes.buffer).setUint32(4,data.length,true)
  bytes.set(data,8)
  return bytes
}

export async function* tagged(bytes:Uint8Array,format:string,w:number,h:number,{exif,icc}:Tags){
  if(format==='jpg'){
    yield bytes.subarray(0,2)
    yield segment(225,'Exif\0\0',exif)
    yield segment(226,'ICC_PROFILE\0\x01\x01',icc)
    yield bytes.subarray(2)
    return
  }
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const parts:Uint8Array[]=[]
  let alpha=false
  for(let i=12;i+8<=bytes.length;){
    const id=view.getUint32(i),n=view.getUint32(i+4,true)
    const end=i+8+n+n%2
    if(end>bytes.length)throw Error('WebP が不正です')
    if(id===0x414c5048 || (id===0x5650384c && (bytes[i+12]&16)))alpha=true
    if(id===0x414c5048||id===0x5650384c||id===0x56503820)parts.push(bytes.subarray(i,end))
    i=end
  }
  const head=Uint8Array.of(alpha?0x38:0x28,0,0,0,w-1,(w-1)>>8,0,h-1,(h-1)>>8,0)
  parts.unshift(chunk('VP8X',head),chunk('ICCP',icc))
  parts.push(chunk('EXIF',exif))
  const riff=new TextEncoder().encode('RIFF    WEBP')
  new DataView(riff.buffer).setUint32(4,parts.reduce((n,b)=>n+b.length,4),true)
  yield riff
  yield* parts
}

function boxHeader(type:string,length:number){
  const bytes=new Uint8Array(8)
  new DataView(bytes.buffer).setUint32(0,length+8)
  bytes.set(new TextEncoder().encode(type),4)
  return bytes
}

export async function* archiveImage(bytes:Uint8Array,format:'jp2'|'jxl',tags:Tags){
  if(format==='jp2'){
    // Keep the metadata ahead of the codestream for bounded header readers.
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    let i=0
    while(i+8<=bytes.length && view.getUint32(i+4)!==0x6a703263){
      const size=view.getUint32(i)
      if(size<8||i+size>bytes.length)throw Error('JPEG 2000 のヘッダーが不正です')
      i+=size
    }
    yield bytes.subarray(0,i)
    yield boxHeader('uuid',16+tags.exif.length)
    yield new TextEncoder().encode('JpgTiffExif->JP2')
    yield tags.exif
    yield bytes.subarray(i)
  }else{
    const raw=bytes[0]===255
    if(raw){
      yield Uint8Array.of(0,0,0,12,74,88,76,32,13,10,135,10)
      yield boxHeader('ftyp',12)
      yield new TextEncoder().encode('jxl \0\0\0\0jxl ')
    }else{
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
      const start=12+view.getUint32(12)
      yield bytes.subarray(0,start)
      bytes=bytes.subarray(start)
    }
    yield boxHeader('Exif',4+tags.exif.length)
    yield new Uint8Array(4)
    yield tags.exif
    if(raw)yield boxHeader('jxlc',bytes.length)
    yield bytes
  }
}
