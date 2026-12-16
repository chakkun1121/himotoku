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
