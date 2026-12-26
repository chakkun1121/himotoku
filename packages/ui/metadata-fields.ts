import type { BackendAdapter, OpenedImage } from '../core'
import type { Raster } from '../core/raster'
import { embeddedFields, fields, originalText, restoreText, toolFields, type Field } from '../core/metadata'
import { iiifCredit } from '../core/iiif'
import { nativeSizes } from '../file-launch/android'

function bytes(size:number) {
  const exact = size.toLocaleString('ja-JP')+' バイト'
  const unit = Math.min(3,Math.floor(Math.log2(size)/10))
  return unit>0 ? (size/1024**unit).toFixed(2)+' '+['B','KiB','MiB','GiB'][unit]+'（'+exact+'）' : exact
}

export async function metadataFields(backend:BackendAdapter,item:OpenedImage,image:Raster,
  active:()=>boolean,update:(message:string,rows:Field[])=>void) {
  const rows=fields('基本情報',{'画像サイズ':image.naturalWidth+' × '+image.naturalHeight+' px'})
  const row=(name:string,value:string)=>rows.push({group:'基本情報',name,value})
  if(image.layers)row('画像数',String(image.layers.length))
  function show(message:string,additional:Field[]=[]) {
    if(active())update(message,rows.concat(additional))
    }
    if(item.url) {
      row('形式','IIIF')
      const credit=iiifCredit(item.metadata,item.url)
      if(credit.title)row('作品名',credit.title)
      row('出典',credit.source)
      if(credit.provider&&credit.provider!==credit.source)row('提供元',credit.provider)
      if(credit.rights)row('利用条件',credit.rights)
      row('URL',item.url)
      const {metadata,...other}=item.metadata??{}
      const records=Array.isArray(metadata)?metadata.flatMap(entry=>
        entry && typeof entry==='object' ? fields('IIIF · metadata',{[typeof entry.label==='string'?entry.label:JSON.stringify(entry.label)??'metadata']:entry.value}) : []) : []
      show('IIIF',fields('IIIF',other).concat(records))
      return
    }
    if(image.layers) {
      row('連結元',image.layers.map(l=>l.image.source ? item.gallery?.names[l.image.source.index] : item.name).join('\n'))
      show('連結画像')
      return
    }
    row('ファイル名',item.name)
    const file=item.file
    row('形式',file?.type || item.name.split('.').pop()?.toUpperCase() || '不明')
    show('読み込み中')
    let header:Uint8Array
    try {
      if(file) {
        row('パス',file.webkitRelativePath || 'この環境では取得できません')
        row('容量',bytes(nativeSizes.get(file) ?? file.size))
        if(file.lastModified)row('更新日時',new Date(file.lastModified).toLocaleString('ja-JP'))
        header=image.metadataHeader ? await image.metadataHeader() : new Uint8Array(await file.slice(0,1<<20).arrayBuffer())
      } else if(image.source && backend.imageInfo) {
        const info=await backend.imageInfo(image.source)
        row('パス',info.path)
        row('容量',bytes(info.size))
        if(info.modified!==null)row('更新日時',new Date(info.modified).toLocaleString('ja-JP'))
        header=await backend.metadataHeader?.(image.source)??new Uint8Array()
      } else return show('基本情報のみ')
    } catch {return show('ファイル情報を取得できませんでした')}
    if(!active())return
    const text=originalText(header)
    let reason=''
    if(image.source && backend.imageTags) {
      show('ExifTool で読み込み中',text)
      try {
        const tags=await backend.imageTags(image.source)
        if(tags)return show('ExifTool',restoreText(toolFields(tags),text))
        reason='ExifTool 未検出　'
      } catch(e) {reason=String(e)+'　'}
    }
    if(active())show(reason+'内蔵解析（先頭 1 MiB）',restoreText(await embeddedFields(header),text))
  }
