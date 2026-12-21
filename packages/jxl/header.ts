// Read only the SizeHeader before allocating a libjxl frame. Container boxes
// may split the codestream (jxlp), even in the middle of its header.
export function dimensions(bytes:Uint8Array){
  const invalid=()=>{throw Error('JPEG XL のヘッダーを読み取れません')}
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let data=bytes
  if(bytes[0]!==255){
    if(bytes.length<12||view.getUint32(0)!==12||view.getUint32(4)!==0x4a584c20||view.getUint32(8)!==0x0d0a870a)return invalid()
    const header:number[]=[]
    for(let pos=12;pos+8<=bytes.length&&header.length<12;){
      const size=view.getUint32(pos),type=view.getUint32(pos+4)
      let start=pos+8
      if(size===1 && pos+16>bytes.length)return invalid()
      const end=size===0?bytes.length:pos+(size===1?Number(view.getBigUint64(start)):size)
      if(size===1)start+=8
      if(type===0x6a786c70)start+=4
      if(end<start||end>bytes.length)return invalid()
      if(type===0x6a786c63||type===0x6a786c70){
        header.push(...bytes.subarray(start,Math.min(end,start+12-header.length)))
      }
      pos=end
    }
    data=Uint8Array.from(header)
  }
  if(data[0]!==255||data[1]!==10)return invalid()
  let offset=16
  function bits(n:number):number{
    if(offset+n>data.length*8)return invalid()
    let value=0
    for(let i=0;i<n;i++,offset++)value|=((data[offset>>3]>>(offset&7))&1)<<i
    return value
  }
  const small=bits(1)
  const side=()=>small?8*(1+bits(5)):1+bits([9,13,18,30][bits(2)])
  const height=side(),ratio=bits(3)
  const width=ratio?Math.floor(height*[0,1,12/10,4/3,3/2,16/9,5/4,2][ratio]):side()
  return {width,height}
}
