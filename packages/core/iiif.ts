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
export function services(data: unknown, url: string): string[] {
  const manifest = object(data)
  if (manifest.width && manifest.height && !manifest.items) return [url]
  const canvases = manifest.items ? array(manifest.items) : array(manifest.sequences).flatMap(s=>array(s.canvases))
  const result: string[] = []
  for (const canvas of canvases) {
    const annotations = canvas.images ? array(canvas.images) : array(canvas.items).flatMap(p=>array(p.items))
    for (const annotation of annotations) {
      const body = array(annotation.body ?? annotation.resource)[0]
      const service = array(body?.service).find(s=>id(s))
      if (service) {
        result.push(httpUrl(id(service).replace(/\/(info\.json)?$/,'')+'/info.json',url))
        break
      }
    }
  }
  if (!result.length) throw new Error('画像サービスが見つかりません')
  return result
}
export function parseInfo(data: unknown, url: string) {
  const info = object(data)
  const naturalWidth = Number(info.width), naturalHeight = Number(info.height)
  if (![naturalWidth,naturalHeight].every(n=>Number.isSafeInteger(n)&&n>0)) throw new Error('画像の寸法が不正です')
  const base = httpUrl(id(info)||url.replace(/\/info\.json.*$/,''),url).replace(/\/$/,'')
  const v3 = info.type==='ImageService3'||String(info['@context']).includes('/image/3/')
  const tile = array(info.tiles)[0]
  const tileWidth = Number(tile?.width)||512
  const tileHeight = Number(tile?.height)||tileWidth
  if (![tileWidth,tileHeight].every(n=>Number.isSafeInteger(n)&&n>0)) throw new Error('タイル寸法が不正です')
  const factors = Array.isArray(tile?.scaleFactors) ? tile.scaleFactors.map(Number).filter(n=>Number.isInteger(n)&&n>0) : undefined
  function request({x,y,w,h,step}:Region) {
    const width = Math.min(naturalWidth-x,w*step), height = Math.min(naturalHeight-y,h*step)
    const size = v3 ? w+','+h : w+','
    return base+'/'+[x,y,width,height].join(',')+'/'+size+'/0/default.jpg'
  }
  return { naturalWidth,naturalHeight,tileWidth,tileHeight,factors,request }
}
