import { parse } from 'exifr'
import type { BackendAdapter, OpenedImage } from '../core'
import type { Raster } from '../core/raster'
import { nativeSizes } from '../file-launch/android'

const tags = {
  DateTimeOriginal:'撮影日時', Make:'メーカー', Model:'カメラ', LensModel:'レンズ',
  FNumber:'絞り値', ExposureTime:'露出時間（秒）', ISO:'ISO 感度', FocalLength:'焦点距離（mm）',
  Artist:'作成者', Copyright:'著作権', Software:'ソフトウェア', ImageDescription:'説明',
  Orientation:'画像の向き', ColorSpace:'色空間'
}

function bytes(size:number) {
  const exact = size.toLocaleString('ja-JP')+' バイト'
  const unit = Math.min(3,Math.floor(Math.log2(size)/10))
  return unit>0 ? (size/1024**unit).toFixed(2)+' '+['B','KiB','MiB','GiB'][unit]+'（'+exact+'）' : exact
}

export function imageDetails(root:HTMLElement, backend:BackendAdapter) {
  const dialog = document.createElement('dialog')
  dialog.className = 'image-details'
  dialog.setAttribute('aria-label','画像情報')
  dialog.innerHTML = '<header><h2>画像情報</h2><button autofocus>閉じる</button></header><dl></dl>'
  root.append(dialog)
  dialog.querySelector('button')!.onclick = () => dialog.close()

  async function fill(list:HTMLDListElement, item:OpenedImage, image:Raster) {
    function row(label:string, value:string) {
      const key = document.createElement('dt')
      const text = document.createElement('dd')
      key.textContent = label
      text.textContent = value
      list.append(key,text)
    }
    row('画像サイズ', image.naturalWidth+' × '+image.naturalHeight+' px')
    if (image.layers) row('画像数',String(image.layers.length))
    if (item.url) {
      row('形式','IIIF')
      row('URL',item.url)
      return
    }
    if (image.layers) {
      row('連結元',item.gallery?.order.map(i=>item.gallery!.names[i]).join('\n') ?? item.name)
      return
    }
    row('ファイル名',item.name)
    const file = item.file
    row('形式',file?.type || item.name.split('.').pop()?.toUpperCase() || '不明')
    let header:Uint8Array
    try {
      if (file) {
        row('パス',file.webkitRelativePath || 'この環境では取得できません')
        row('容量',bytes(nativeSizes.get(file) ?? file.size))
        if (file.lastModified) row('更新日時',new Date(file.lastModified).toLocaleString('ja-JP'))
        header = new Uint8Array(await file.slice(0,128*1024).arrayBuffer())
      } else if (image.source && backend.imageInfo) {
        const info = await backend.imageInfo(image.source)
        row('パス',info.path)
        row('容量',bytes(info.size))
        if (info.modified !== null) row('更新日時',new Date(info.modified).toLocaleString('ja-JP'))
        header = Uint8Array.from(info.header)
      } else return
    } catch {
      row('ファイル情報','取得できませんでした')
      return
    }
    if (!header.length) return
    // Optional metadata may be absent, truncated or malformed.
    const data = await parse(header,{pick:Object.keys(tags),gps:false}).catch(()=>undefined)
    for (const [tag,label] of Object.entries(tags)) {
      const value = data?.[tag]
      if (value != null && value !== '') row(label,value instanceof Date ? value.toLocaleString('ja-JP') : String(value))
    }
  }

  return {
    show(item:OpenedImage,image:Raster) {
      const list = document.createElement('dl')
      dialog.querySelector('dl')!.replaceWith(list)
      void fill(list,item,image)
      dialog.showModal()
    },
    close() { dialog.close() }
  }
}
