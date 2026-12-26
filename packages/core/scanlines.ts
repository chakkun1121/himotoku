export type PngHeader = { width:number, height:number, channels:number }

// Non-interlaced 8-bit RGB/RGBA PNGs can be read without a giant browser texture.
export async function pngHeader(file: Blob):Promise<PngHeader | undefined> {
  if(file.size<33) return
  const header = new DataView(await file.slice(0,33).arrayBuffer())
  if(header.getUint32(0)!==0x89504e47 || header.getUint32(4)!==0x0d0a1a0a ||
    header.getUint32(12)!==0x49484452 || header.getUint8(24)!==8 || header.getUint8(28)!==0) return
  const color=header.getUint8(25)
  if(color!==2 && color!==6) return
  return {width:header.getUint32(16),height:header.getUint32(20),channels:color===2?3:4}
}

function paeth(a:number,b:number,c:number) {
  const x=Math.abs(b-c), y=Math.abs(a-c), z=Math.abs(a+b-2*c)
  return x<=y && x<=z ? a : y<=z ? b : c
}

export async function* scanlines(file:Blob, header:PngHeader) {
  // Parse IDAT lazily. A single chunk can itself be hundreds of MiB.
  let offset=8, remaining=0
  const stream=new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller){
      while(!remaining){
        if(offset+12>file.size)throw Error('画像が不完全です')
        const view=new DataView(await file.slice(offset,offset+8).arrayBuffer())
        const size=view.getUint32(0),type=view.getUint32(4)
        if(offset+size+12>file.size)throw Error('画像が不完全です')
        if(type===0x49454e44){controller.close();return}
        if(type===0x49444154)remaining=size
        offset+=size+12
      }
      const begin=offset-4-remaining, count=Math.min(remaining,256*1024)
      controller.enqueue(new Uint8Array(await file.slice(begin,begin+count).arrayBuffer()))
      remaining-=count
    }
  }).pipeThrough(new DecompressionStream('deflate'))
  const reader=stream.getReader()
  const {width,height,channels}=header
  const stride=width*channels
  let previous=new Uint8Array(stride+1)
  let row=new Uint8Array(stride+1),filled=0,y=0
  try {
    for(;;) {
      const {done,value}=await reader.read()
      if(done) break
      for(let i=0;i<value.length;){
        const n=Math.min(row.length-filled,value.length-i)
        row.set(value.subarray(i,i+n),filled)
        filled+=n;i+=n
        if(filled<row.length) continue
        const pixels=row.subarray(1), prev=previous.subarray(1), filter=row[0]
        if(filter>4 || ++y>height) throw new Error('不正なＰＮＧです')
        if(filter) for(let j=0;j<stride;j++){
          const a=j>=channels?pixels[j-channels]:0
          const b=prev[j], c=j>=channels?prev[j-channels]:0
          pixels[j]+=filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c)
        }
        yield pixels
        const spare=previous
        previous=row
        row=spare
        filled=0
      }
    }
    if(filled || y!==height) throw new Error('画像が不完全です')
  } finally { await reader.cancel() }
}
