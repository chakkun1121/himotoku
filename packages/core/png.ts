import { Zlib, zlibSync } from 'fflate'

const table = Uint32Array.from({length:256},(_,i)=>{
  for(let n=0;n<8;n++) i=i&1 ? (i>>>1)^0xedb88320 : i>>>1
  return i
})
function chunk(type:string,bytes:Uint8Array) {
  const result = new Uint8Array(bytes.length+12)
  const data = new DataView(result.buffer)
  data.setUint32(0,bytes.length)
  result.set(new TextEncoder().encode(type),4)
  result.set(bytes,8)
  let crc=0xffffffff
  for(let i=4;i<result.length-4;i++) crc=table[(crc^result[i])&255]^(crc>>>8)
  data.setUint32(result.length-4,~crc)
  return result
}

// RGBA scanlines, bounded by the size of one strip, not a full scroll canvas.
export async function* png(width:number,height:number,rows:AsyncIterable<Uint8Array>,tags?:import('../archive').Tags) {
  yield Uint8Array.of(137,80,78,71,13,10,26,10)
  const header=new Uint8Array(13)
  const data=new DataView(header.buffer)
  data.setUint32(0,width); data.setUint32(4,height)
  header[8]=8;header[9]=6
  yield chunk('IHDR',header)
  if(tags){
    const compressed=zlibSync(tags.icc)
    const profile=new Uint8Array(compressed.length+6)
    profile.set([115,82,71,66,0,0])
    profile.set(compressed,6)
    yield chunk('iCCP',profile)
    yield chunk('eXIf',tags.exif)
  }
  const blocks:Uint8Array[]=[]
  const zip = new Zlib({level:3},bytes=>blocks.push(chunk('IDAT',bytes)))
  let count=0
  for await(const row of rows) {
    if(row.length!==width*4+1) throw new Error('画像の幅が一致しません')
    zip.push(row,++count===height)
    while(blocks.length) yield blocks.shift()!
  }
  if(count!==height) throw new Error('画像の高さが一致しません')
  yield chunk('IEND',new Uint8Array())
}
