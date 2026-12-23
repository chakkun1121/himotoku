import type { Region } from './raster'

type Json = Record<string,unknown>
const object = (v: unknown): Json => v && typeof v==='object' ? v as Json : {}
const array = (v: unknown): Json[] => (Array.isArray(v)?v:[v]).filter(Boolean).map(object)
const id = (v: Json) => String(v.id ?? v['@id'] ?? '')
export function httpUrl(url: string, base?: string) {
  const u = new URL(url,base)
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password) throw new Error('画像のアドレスが不正です')
  return u.href
}
function flexible(info: Json) {
  const profile=Array.isArray(info.profile)?info.profile[0]:info.profile
  return /(?:^|\/)level[12](?:\.json)?$/.test(String(profile))
}

export function serviceEntries(data: unknown, url: string) {
  const manifest = object(data)
  if (manifest.width && manifest.height && !manifest.items) return [{url,info:manifest}]
  const canvases = manifest.items ? array(manifest.items) : array(manifest.sequences).flatMap(s=>array(s.canvases))
  const result: {url:string,info?:Json}[] = []
  for (const canvas of canvases) {
    const annotations = canvas.images ? array(canvas.images) : array(canvas.items).flatMap(p=>array(p.items))
    for (const annotation of annotations) {
      const body = array(annotation.body ?? annotation.resource)[0]
      const service = array(body?.service).find(s=>id(s))
      if (service) {
        const base=id(service).replace(/\/(info\.json)?$/,'')
        // Use only dimensions declared for the full image, never the canvas
        // or a resized derivative. Other services still require info.json.
        const full=id(body).startsWith(base+'/full/full/0/') && body.width && body.height && flexible(service)
        result.push({url:httpUrl(base+'/info.json',url),info:full ?
          {...service,width:body.width,height:body.height} : undefined})
        break
      }
    }
  }
  if (!result.length) throw new Error('画像サービスが見つかりません')
  return result
}
export function services(data: unknown, url: string) {
  return serviceEntries(data,url).map(entry=>entry.url)
}
export function parseInfo(data: unknown, url: string) {
  const info = object(data)
  const naturalWidth = Number(info.width), naturalHeight = Number(info.height)
  if (![naturalWidth,naturalHeight].every(n=>Number.isSafeInteger(n)&&n>0)) throw new Error('画像の寸法が不正です')
  const base = httpUrl(id(info)||url.replace(/\/info\.json.*$/,''),url).replace(/\/$/,'')
  const v3 = info.type==='ImageService3'||String(info['@context']).includes('/image/3/')
  const tile = array(info.tiles)[0]
  const adaptive=flexible(info)
  const tileWidth = adaptive ? Math.min(512,Number(info.maxWidth)||512,Math.floor(Math.sqrt(Number(info.maxArea)||512**2))) : Number(tile?.width)||512
  const tileHeight = adaptive ? Math.min(tileWidth,Number(info.maxHeight)||512) : Number(tile?.height)||tileWidth
  if (![tileWidth,tileHeight].every(n=>Number.isSafeInteger(n)&&n>0)) throw new Error('タイル寸法が不正です')
  if (tileWidth*tileHeight>4194304) throw new Error('タイルが大きすぎます')
  const factors = !adaptive && Array.isArray(tile?.scaleFactors) ? tile.scaleFactors.map(Number).filter(n=>Number.isInteger(n)&&n>0) : undefined
  function request({x,y,w,h,step}:Region) {
    const width = Math.min(naturalWidth-x,w*step), height = Math.min(naturalHeight-y,h*step)
    const size = v3 ? w+','+h : w+','
    return base+'/'+[x,y,width,height].join(',')+'/'+size+'/0/default.jpg'
  }
  return { naturalWidth,naturalHeight,tileWidth,tileHeight,factors,adaptive,request }
}

export const ndlExample='https://dl.ndl.go.jp/api/iiif/2541003/manifest.json#himotoku-example'

// Presentation 2 uses strings and language-tagged values, Presentation 3
// uses language maps. Keep supplied markup out of the live document.
function plain(value:string){
  return value.replace(/<[^>]*>/g,' ').replace(/&(#x[\da-f]+|#\d+|amp|quot|lt|gt|apos|nbsp);/gi,(match,key:string)=>{
    if(key.startsWith('#')){
      const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1))
      return n>0&&n<=0x10ffff?String.fromCodePoint(n):match
    }
    return ({amp:'&',quot:'"',lt:'<',gt:'>',apos:"'",nbsp:' '} as Record<string,string>)[key.toLowerCase()]??match
  }).replace(/\s+/g,' ').trim()
}
function iiifText(value:unknown,depth=0):string{
  if(depth>6||value==null)return ''
  if(typeof value==='string')return plain(value)
  const text=(v:unknown)=>iiifText(v,depth+1)
  if(Array.isArray(value)){
    const ja=value.filter(v=>/^ja(?:-|$)/i.test(String(object(v)['@language'])))
    return (ja.length?ja:value).map(text).filter(Boolean).join('・')
  }
  const map=object(value)
  const ja=Object.keys(map).find(k=>/^ja(?:-|$)/i.test(k))
  return text(map['@value']??map.value??map.label??(ja?map[ja]:undefined)??map.none??map.en??
    Object.entries(map).find(([k,v])=>!k.startsWith('@')&&Array.isArray(v))?.[1])
}
export function iiifCredit(metadata:unknown,url:string){
  const data=object(metadata)
  const records=array(data.metadata)
  const field=(pattern:RegExp)=>iiifText(records.find(r=>pattern.test(iiifText(r.label)))?.value)
  const title=iiifText(data.label)||field(/^(Title|作品名|書名|タイトル)$/i)
  const provider=array(data.provider).map(p=>iiifText(p.label)).filter(Boolean).join('・')
  const attribution=iiifText(data.requiredStatement)||iiifText(data.attribution)
  const host=new URL(url).hostname
  const source=attribution||provider||field(/^(出典|所蔵|所蔵者|所蔵機関|提供元|提供者|Source|Repository|Attribution)$/i)||
    (host==='dl.ndl.go.jp'?'国立国会図書館':host)
  const rights=iiifText(data.rights??data.license)
  return {title,source,rights,provider}
}
