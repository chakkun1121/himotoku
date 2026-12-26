import { object, array } from './iiif-json'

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
