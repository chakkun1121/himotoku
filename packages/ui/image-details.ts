import type { BackendAdapter, OpenedImage } from '../core'
import type { Raster } from '../core/raster'
import { decodeText, embeddedFields, fields, originalText, restoreText, toolFields, type Encoding, type Field } from '../core/metadata'
import { iiifCredit } from '../core/iiif'
import { nativeSizes } from '../file-launch/android'

// Labels augment tag identifiers. They never determine which fields are shown.
const labels = new Map(Object.entries({
  DateTimeOriginal:'撮影日時', Make:'メーカー', Model:'カメラ', LensModel:'レンズ',
  FNumber:'絞り値', ExposureTime:'露出時間', ISO:'ISO 感度', FocalLength:'焦点距離',
  Artist:'作成者', Copyright:'著作権', Software:'ソフトウェア', ImageDescription:'説明',
  Orientation:'画像の向き', ColorSpace:'色空間', UserComment:'コメント', Creator:'作成者',
  Title:'タイトル', Description:'説明', Rights:'権利', Credit:'クレジット', Source:'出典',
  UsageTerms:'利用条件', Keywords:'キーワード', Subject:'主題', Identifier:'識別子',
  'Caption-Abstract':'キャプション', CreateDate:'作成日時', ModifyDate:'更新日時'
}))

function bytes(size:number) {
  const exact = size.toLocaleString('ja-JP')+' バイト'
  const unit = Math.min(3,Math.floor(Math.log2(size)/10))
  return unit>0 ? (size/1024**unit).toFixed(2)+' '+['B','KiB','MiB','GiB'][unit]+'（'+exact+'）' : exact
}

export function imageDetails(root:HTMLElement, backend:BackendAdapter) {
  const dialog = document.createElement('dialog')
  dialog.className = 'image-details'
  dialog.setAttribute('aria-label','画像情報')
  dialog.innerHTML = `<header>
    <h2>画像情報</h2><button autofocus>閉じる</button>
    <div class="tag-controls">
      <select class="source-file" aria-label="連結元の画像" hidden></select>
      <input type="search" aria-label="メタデータを検索" placeholder="グループ・タグ・値を検索">
      <label>文字コード <select class="code" aria-label="文字コード">
        <option value="auto">自動</option><option value="utf-8">UTF-8</option>
        <option value="shift_jis">Shift-JIS</option><option value="euc-jp">EUC-JP</option>
        <option value="windows-1252">Windows-1252</option>
      </select></label>
    </div>
  </header>
  <div class="tag-status" role="status"></div>
  <div class="tag-list"></div>`
  root.append(dialog)
  const search=dialog.querySelector('input')!
  const encoding=dialog.querySelector<HTMLSelectElement>('.code')!
  const source=dialog.querySelector<HTMLSelectElement>('.source-file')!
  const status=dialog.querySelector<HTMLElement>('.tag-status')!
  const list=dialog.querySelector<HTMLElement>('.tag-list')!
  let entries:Field[]=[]
  let note='', revision=0
  const normalize=(s:string)=>s.normalize('NFKC').toLowerCase()

  function render() {
    const query=normalize(search.value.trim())
    const groups=new Map<string,HTMLDListElement>()
    const fragment=document.createDocumentFragment()
    let count=0
    for(const field of entries) {
      const {name,group,raw}=field
      const value=raw && encoding.value!=='auto' ? decodeText(raw,encoding.value as Encoding).replace(/\0+$/g,'') : field.value
      const label=labels.get(name)
      if(query && !normalize([group,label,name,value].join(' ')).includes(query))continue
      let dl=groups.get(group)
      if(!dl) {
        const heading=document.createElement('h3')
        heading.textContent=group
        dl=document.createElement('dl')
        groups.set(group,dl)
        fragment.append(heading,dl)
      }
      const key=document.createElement('dt')
      const text=document.createElement('dd')
      key.textContent=label ? label+' · '+name : name
      text.textContent=value
      dl.append(key,text)
      count++
    }
    status.textContent=note+'　'+count+' / '+entries.length+' 件'
    list.replaceChildren(fragment)
    encoding.disabled=!entries.some(field=>field.raw)
  }

  search.oninput=()=>{render();dialog.scrollTop=0}
  encoding.onchange=render
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  dialog.onclose=()=>{
    if(dialog.open)return
    revision++
    entries=[]
    source.onchange=null
    source.replaceChildren()
    list.replaceChildren()
  }

  async function fill(item:OpenedImage, image:Raster, request:number) {
    const rows=fields('基本情報',{'画像サイズ':image.naturalWidth+' × '+image.naturalHeight+' px'})
    const row=(name:string,value:string)=>rows.push({group:'基本情報',name,value})
    if(image.layers)row('画像数',String(image.layers.length))
    function show(message:string,additional:Field[]=[]) {
      if(request!==revision || !dialog.open)return
      entries=rows.concat(additional)
      note=message
      render()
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
    if(request!==revision)return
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
    if(request===revision)show(reason+'内蔵解析（先頭 1 MiB）',restoreText(await embeddedFields(header),text))
  }

  return {
    show(item:OpenedImage,image:Raster) {
      search.value=''
      encoding.value='auto'
      dialog.showModal()
      dialog.scrollTop=0
      const layers=item.url ? undefined : image.layers
      source.hidden=!layers
      source.replaceChildren()
      if(layers) {
        source.add(new Option('連結画像全体',''))
        for(const [i,layer] of layers.entries()) {
          const index=layer.image.source?.index
          const name=index===undefined ? undefined : item.gallery?.names[index]
          source.add(new Option((i+1)+' · '+(name??'画像'),String(i)))
        }
      }
      function load() {
        const request=++revision
        const layer=source.value!=='' ? layers?.[Number(source.value)]?.image : undefined
        const entry=layer?.source ? {name:item.gallery?.names[layer.source.index]??item.name,image:layer} : item
        dialog.scrollTop=0
        void fill(entry,layer??image,request).catch(()=>{
          if(request===revision)status.textContent='一部のメタデータを解析できませんでした'
        })
      }
      source.onchange=load
      load()
    },
    close() { dialog.close() }
  }
}
