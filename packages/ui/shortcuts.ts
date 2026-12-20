import './shortcuts.css'

const groups = [
  ['基本操作', ['Ctrl+O','ファイルを開く'], ['O','開くメニュー'], ['H','履歴'], ['Ctrl+,','設定'],
   ['?','この一覧'], ['F1','手引き'], ['Esc','閉じる・一段戻る']],
  ['鑑賞', ['← / Space','次へ'], ['→','前へ'], ['↑ / ↓','上下移動'], ['Shift+← / →','左右移動'],
   ['+ / −','拡大・縮小'], ['0','全体表示'], ['Home','初期表示'], ['End','巻末'], ['I','画像情報']],
  ['表示', ['F / F11','全画面切替'], ['T','道具バー切替'], ['N','夜咄切替'], ['B','栞を記す'], ['Shift+B','栞へ']],
  ['編集', ['E','編集を始める'], ['C','切り取り'], ['R','傾き補正'], ['G','方眼切替'], ['M','長さ測定'],
   ['矢印','継ぎ目を一画素調整'],['Shift+矢印','継ぎ目を十画素調整'],['Enter','道具の確定'], ['Ctrl+S','保存メニュー'], ['Ctrl+P','分割印刷の設定']],
] as const

export function shortcutGuide(root:HTMLElement) {
  const dialog=document.createElement('dialog')
  dialog.className='shortcut-guide'
  dialog.setAttribute('aria-label','キーボードショートカット')
  dialog.innerHTML=`<button autofocus><span>閉じる</span></button>
    <div>${groups.map(([heading,...items])=>`<section><strong>${heading}</strong>
    ${items.map(([key,name])=>`<span><kbd>${key}</kbd>${name}</span>`).join('')}</section>`).join('')}
    <small>Mac では Ctrl の代わりに ⌘ も使えます。</small></div>`
  root.append(dialog)
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  return ()=>{dialog.showModal();dialog.querySelector('div')!.scrollLeft=0}
}

// Only viewer commands should interrupt the browser or a native control.
export function shortcutKey(e:KeyboardEvent) {
  if(e.defaultPrevented || e.isComposing || e.keyCode===229 || e.altKey)return
  const key=e.key.length===1?e.key.toLowerCase():e.key
  if(!e.ctrlKey&&!e.metaKey && (key==='Escape'||key==='F1'))return key
  if(e.target instanceof HTMLElement && (e.target.isContentEditable ||
      e.target.closest('input,textarea,select,[role=textbox]') ||
      ((key===' '||key==='Enter')&&e.target.closest('button:focus-visible,a[href]'))))return
  if(e.ctrlKey||e.metaKey){
    if(['+','=','-','0'].includes(key))return key
    if(!e.shiftKey && !(e.ctrlKey&&e.metaKey))return 'Ctrl+'+key
    return
  }
  if(e.shiftKey && !['+','?','i'].includes(key))return 'Shift+'+key
  return key
}
