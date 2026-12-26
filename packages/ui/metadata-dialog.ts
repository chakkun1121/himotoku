import { decodeText, type Encoding, type Field } from '../core/metadata'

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

export function metadataDialog(root:HTMLElement, onClose:()=>void) {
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
  let note=''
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
    onClose()
    entries=[]
    source.onchange=null
    source.replaceChildren()
    list.replaceChildren()
  }

  return {
    dialog, search, encoding, source, status,
    update(message:string, rows:Field[]) {
      entries=rows
      note=message
      render()
    }
  }
}
