import {updateNotice} from './update-notice'

export type WindowsUpdate = {
  automatic: boolean
  unrestricted(): Promise<boolean>
  configure(value:boolean): Promise<boolean>
  restart(): Promise<void>
}

export function windowsUpdate(check:HTMLButtonElement,options:WindowsUpdate) {
  const notice=updateNotice()
  const label=document.createElement('label')
  const toggle=document.createElement('input')
  toggle.type='checkbox'
  toggle.checked=options.automatic
  label.append(toggle,'更新を自動ダウンロード')
  check.before(label)
  let ready=''
  let busy=false
  let prepare:((manual:boolean)=>Promise<void>)|undefined
  function lock(value:boolean) {
    busy=value
    check.disabled=toggle.disabled=value
  }
  toggle.onchange=async()=>{
    lock(true)
    try {
      toggle.checked=await options.configure(toggle.checked)
      if(!toggle.checked && !ready)notice.clear()
    } catch {
      toggle.checked=!toggle.checked
      window.alert('自動ダウンロードの設定を保存できませんでした')
    } finally {lock(false)}
    if(toggle.checked && !ready)void prepare?.(false)
  }
  return {
    checking:(value:boolean)=>{toggle.disabled=value||busy},
    locked:()=>busy,
    clear(){notice.clear();prepare=undefined;ready=''},
    offer(tag:string,links:HTMLAnchorElement[],download:()=>Promise<void>) {
      function text(value:string) {
        for(const link of links)link.textContent=value
      }
      async function activate(){
        if(busy||check.disabled)return
        if(ready!==tag)return prepare?.(true)
        if(document.querySelector('.edit-mode')) {
          notice.show(tag,'編集を終えてから更新してください。','再起動して更新',activate)
          return
        }
        lock(true)
        try {await options.restart()}
        catch {lock(false);text('再起動できませんでした。再試行')}
      }
      for(const link of links)link.onclick=event=>{event.preventDefault();void activate()}
      if(ready===tag)return text('再起動して更新')
      ready=''
      notice.clear()
      prepare=async manual=>{
        if(busy||ready)return
        lock(true)
        try {
          if(!manual && !await options.unrestricted().catch(()=>false)){
            notice.show(tag,'通信制限あり、または回線不明のため更新を保留中です。','今すぐ取得',activate)
            return
          }
          notice.clear()
          text('更新を取得・確認中…')
          await download()
          ready=tag
          text('再起動して更新')
          notice.show(tag,'最新版があります。更新しますか？','再起動して更新',activate)
        } catch {text('更新の準備に失敗しました。再試行')}
        finally {lock(false)}
      }
      text('更新を準備')
      if(toggle.checked)void prepare(false)
    }
  }
}
