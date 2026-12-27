export type WindowsUpdate = {
  automatic: boolean
  configure(value:boolean): Promise<boolean>
  restart(): Promise<void>
}

export function windowsUpdate(check:HTMLButtonElement,options:WindowsUpdate) {
  const label=document.createElement('label')
  const toggle=document.createElement('input')
  toggle.type='checkbox'
  toggle.checked=options.automatic
  label.append(toggle,'終了時に自動更新')
  check.before(label)
  let ready=false
  let busy=false
  let links:HTMLAnchorElement[]=[]
  let prepare:(()=>Promise<void>)|undefined
  function text(value:string) {
    for(const link of links)link.textContent=value
  }
  function lock(value:boolean) {
    busy=value
    check.disabled=toggle.disabled=value
  }
  toggle.onchange=async()=>{
    lock(true)
    try {
      toggle.checked=await options.configure(toggle.checked)
      if(!toggle.checked && ready) {
        ready=false
        text('更新を準備')
      }
    } catch {
      toggle.checked=!toggle.checked
      window.alert('自動更新の設定を保存できませんでした')
    } finally {lock(false)}
    if(toggle.checked && !ready)void prepare?.()
  }
  return {
    locked:()=>busy||ready,
    offer(items:HTMLAnchorElement[],download:()=>Promise<void>) {
      links=items
      prepare=async()=>{
        if(busy||ready)return
        lock(true)
        text('更新を取得・確認中…')
        try {
          await download()
          ready=true
          text('再起動して更新')
        } catch {text('更新の準備に失敗しました。再試行')}
        finally {lock(false);check.disabled=ready}
      }
      for(const link of links)link.onclick=async event=>{
        event.preventDefault()
        if(busy)return
        if(!ready)return prepare?.()
        if(document.querySelector('.edit-mode')) {
          text('編集を終えてから再起動して更新')
          return
        }
        lock(true)
        try {await options.restart()}
        catch {lock(false);check.disabled=true;text('再起動できませんでした。再試行')}
      }
      text('更新を準備')
      if(toggle.checked)void prepare()
    }
  }
}
