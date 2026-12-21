import './ratio-picker.css'

// Each column groups free/square, landscape, or portrait presets.
const ratios = ['', '1:1', '4:5', '4:3', '3:2', '16:9', '3:4', '2:3', '9:16']
function shape(value:string) {
  const [w,h]=(value||'4:3').split(':').map(Number)
  const unit=24/Math.max(w,h)
  return `<i aria-hidden="true" style="width:${w*unit}px;height:${h*unit}px"></i>`
}
const label = (value:string) => value || '自由'

export const ratioPicker = `<button type="button" class="ratio" aria-haspopup="dialog">
  <span>縦横比<b>自由</b></span></button>`

export function mountRatioPicker(root:HTMLElement) {
  const trigger=root.querySelector<HTMLButtonElement>('.ratio')!
  const dialog=document.createElement('dialog')
  dialog.className='ratio-picker'
  dialog.setAttribute('aria-label','選択範囲の縦横比')
  dialog.innerHTML=`<strong>縦横比</strong><div>${ratios.map(r=>
    `<button type="button" value="${r}">${shape(r)}<span>${label(r)}</span></button>`).join('')}</div>
    <button type="button" class="dismiss"><span>閉じる</span></button>`
  root.append(dialog)
  const choices=dialog.querySelectorAll<HTMLButtonElement>('button[value]')
  trigger.onclick=()=>{
    for(const item of choices) item.setAttribute('aria-pressed',String(item.value===trigger.value))
    dialog.showModal()
    dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]')!.focus()
  }
  for(const item of choices) item.onclick=()=>{
    trigger.value=item.value
    trigger.querySelector('b')!.textContent=label(item.value)
    dialog.close()
    trigger.dispatchEvent(new Event('change',{bubbles:true}))
  }
  dialog.querySelector<HTMLButtonElement>('.dismiss')!.onclick=()=>dialog.close()
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.onclick=e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
  }
  return trigger
}
