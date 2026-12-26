import {parse} from 'exifr'
import type { Field } from './text-encoding'
export * from './text-encoding'
export { originalText } from './original-text'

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
