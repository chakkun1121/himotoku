import {parse} from 'exifr'

export type Field = {group:string,name:string,value:string,raw?:Uint8Array}
export type Encoding = 'auto'|'utf-8'|'shift_jis'|'euc-jp'|'windows-1252'

export function decodeText(bytes:Uint8Array,encoding:Encoding='auto') {
  if(encoding!=='auto')return new TextDecoder(encoding).decode(bytes)
  for(const charset of ['utf-8','shift_jis','euc-jp','windows-1252']){
    try {return new TextDecoder(charset,{fatal:true}).decode(bytes)} catch { /* try next */ }
  }
  return new TextDecoder().decode(bytes)
}

// ExifTool substitutes a placeholder for binary blocks in JSON mode.
// Numeric lists, structured records, empty strings, false and zero are data.
function printable(value:unknown):unknown {
  if(value==null || value instanceof ArrayBuffer || value instanceof DataView || value instanceof Uint8Array)return
  if(typeof value==='string' && /^\(Binary data \d+ bytes?, use -b option to extract\)$/.test(value))return
  if(ArrayBuffer.isView(value))return Array.from(value as unknown as ArrayLike<number>)
  if(Array.isArray(value)) {
    const list=value.map(printable).filter(v=>v!==undefined)
    if(list.length || !value.length)return list
    return
  }
  if(typeof value==='object'){
    const entries=Object.entries(value)
    const text=entries.map(([key,v])=>[key,printable(v)]).filter(([,v])=>v!==undefined)
    if(text.length || !entries.length)return Object.fromEntries(text)
    return
  }
  return value
}

export function fields(group:string,values:Record<string,unknown>):Field[] {
  const result:Field[]=[]
  for(const [name,v] of Object.entries(values)){
    const text=printable(v)
    if(text!==undefined)result.push({group,name,value:typeof text==='object'?JSON.stringify(text,null,2):String(text)})
  }
  return result
}

export function toolFields(values:Record<string,unknown>):Field[] {
  return fields('File',values).map(field=>{
    const sep=field.name.lastIndexOf(':')
    return sep<0 ? field : {...field,group:field.name.slice(0,sep),name:field.name.slice(sep+1)}
  })
}

export async function embeddedFields(header:Uint8Array):Promise<Field[]> {
  const data=await parse(header,{
    mergeOutput:false, sanitize:false, reviveValues:false, gps:true, ifd1:true, interop:true,
    icc:true, iptc:true, xmp:true, jfif:true, userComment:true, makerNote:true
  }).catch(()=>undefined)
  return Object.entries(data??{}).flatMap(([group,values])=>
    values && typeof values==='object' ? fields(group,values as Record<string,unknown>) : [])
}

// Recover text before a UTF-8 decoder replaces legacy Japanese bytes.
// Inspect metadata segments only. Never scan compressed image data for tags.
export function originalText(header:Uint8Array):Field[] {
  const result:Field[]=[]
  let remaining=header.length
  function add(group:string,name:string,bytes:Uint8Array,encoding?:string) {
    if(!bytes.length || bytes.length>remaining)return
    remaining-=bytes.length
    const value=(encoding?new TextDecoder(encoding).decode(bytes):decodeText(bytes)).replace(/\0+$/g,'')
    result.push({group,name,value,raw:encoding?undefined:bytes})
  }
  function tiff(data:Uint8Array) {
    if(data.length<8)return
    const v=new DataView(data.buffer,data.byteOffset,data.length)
    const le=v.getUint16(0)===0x4949
    if((!le && v.getUint16(0)!==0x4d4d)||v.getUint16(2,le)!==42)return
    const names:Record<number,string>={269:'DocumentName',270:'ImageDescription',271:'Make',272:'Model',285:'PageName',305:'Software',315:'Artist',316:'HostComputer',33432:'Copyright',37510:'UserComment',42032:'CameraOwnerName',42036:'LensModel'}
    let visitedExif=false
    function directory(offset:number,group:string) {
      if(!offset || offset+2>data.length)return
      const count=v.getUint16(offset,le)
      for(let i=0;i<count;i++) {
        const p=offset+2+i*12
        if(p+12>data.length)return
        const tag=v.getUint16(p,le),type=v.getUint16(p+2,le),n=v.getUint32(p+4,le)
        if(tag===34665 && group==='IFD0' && !visitedExif){
          visitedExif=true
          directory(v.getUint32(p+8,le),'ExifIFD')
          continue
        }
        if(!names[tag] || (type!==2 && !(tag===37510 && type===7)))continue
        const start=n<=4?p+8:v.getUint32(p+8,le)
        if(start+n>data.length)continue
        let bytes=data.subarray(start,start+n)
        if(tag===37510 && bytes.length>=8){
          const prefix=new TextDecoder().decode(bytes.subarray(0,8)).replace(/\0/g,'')
          if(prefix==='UNICODE'){
            const big=bytes[8]===0xfe&&bytes[9]===0xff
            const little=bytes[8]===0xff&&bytes[9]===0xfe
            add(group,names[tag],bytes.subarray(8),big||(!little&&!le)?'utf-16be':'utf-16le')
            continue
          }
          if(['ASCII','JIS',''].includes(prefix))bytes=bytes.subarray(8)
        }
        add(group,names[tag],bytes)
      }
    }
    directory(v.getUint32(4,le),'IFD0')
  }
  const view=new DataView(header.buffer,header.byteOffset,header.length)
  if(header[0]===255 && header[1]===216){
    for(let p=2;p+4<=header.length && header[p]===255;){
      const marker=header[p+1],size=view.getUint16(p+2)
      if(marker===218 || marker===217 || size<2 || p+2+size>header.length)break
      const data=header.subarray(p+4,p+2+size)
      if(marker===225 && new TextDecoder().decode(data.subarray(0,6))==='Exif\0\0')tiff(data.subarray(6))
      if(marker===254)add('File','Comment',data)
      if(marker===237){
        // IPTC-IIM record 2:120 (Caption-Abstract) inside Photoshop APP13.
        for(let i=0;i+5<=data.length;i++)if(data[i]===28 && data[i+1]===2 && data[i+2]===120){
          const n=data[i+3]*256+data[i+4]
          if(i+5+n<=data.length)add('IPTC','Caption-Abstract',data.subarray(i+5,i+5+n))
        }
      }
      p+=2+size
    }
  }else if(header[0]===137 && header[1]===80){
    for(let p=8;p+12<=header.length;){
      const n=view.getUint32(p)
      if(p+12+n>header.length)break
      const type=new TextDecoder().decode(header.subarray(p+4,p+8))
      const data=header.subarray(p+8,p+8+n)
      if(type==='eXIf')tiff(data)
      if(type==='tEXt'||type==='iTXt'){
        const end=data.indexOf(0)
        if(end>0 && end<=79){
          const key=new TextDecoder('windows-1252').decode(data.subarray(0,end))
          if(type==='tEXt')add('PNG',key,data.subarray(end+1))
          else if(data[end+1]===0){
            const lang=data.indexOf(0,end+3)
            const translated=lang>=0?data.indexOf(0,lang+1):-1
            if(translated>=0)add('PNG',key,data.subarray(translated+1),'utf-8')
          }
        }
      }
      p+=n+12
    }
  }else tiff(header)
  return result
}

export function restoreText(tags:Field[],original:Field[]) {
  const rows=tags.slice()
  const key=(row:Field)=>row.group.toLowerCase().replace(/^exififd$/,'exif')+'\0'+row.name.toLowerCase()
  const positions=new Map<string,number[]>()
  for(let i=tags.length-1;i>=0;i--){
    const k=key(tags[i])
    if(!positions.has(k))positions.set(k,[])
    positions.get(k)!.push(i)
  }
  for(const text of original) {
    const index=positions.get(key(text))?.pop()
    if(index===undefined)rows.push(text)
    else rows[index]=text
  }
  return rows
}
