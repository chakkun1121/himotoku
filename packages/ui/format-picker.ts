import type { Format } from '../core/edit'
import './format-picker.css'

const descriptions:Record<Format,[string,string,string]>={
  png:['PNG','線画や文字に','可逆・透過対応'],
  jpg:['JPEG','写真の共有に','非可逆・透過不可'],
  webp:['WebP','ウェブ掲載に','軽量・透過対応'],
  tiff:['TIFF','資料の保存に','非圧縮・大容量'],
  btf:['BigTIFF','四ギガ超の資料に','対応ソフトが必要'],
  bmp:['BMP','旧式ソフト向け','非圧縮・大容量'],
  jp2:['JPEG 2000','資料の配信に','可逆・非可逆'],
  j2k:['JPEG 2000','符号列のみ','可逆・非可逆'],
  jxl:['JPEG XL','高圧縮の保存に','可逆・非可逆'],
}

export function mountFormatPicker(root:HTMLElement,desktop:boolean,choose:(value:Format)=>void){
  const trigger=root.querySelector<HTMLButtonElement>('.format')!
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.title='保存形式を選ぶ'
  const dialog=document.createElement('dialog')
  dialog.className='format-picker'
  dialog.setAttribute('aria-label','保存形式を選ぶ')
  dialog.innerHTML='<header><strong>保存形式</strong><button type="button"><span>閉じる</span></button></header><div></div>'
  root.append(dialog)
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.onclick=e=>{
    if(e.target!==dialog)return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
  }
  const options=dialog.querySelector('div')!
  const buttons=(Object.keys(descriptions) as Format[]).map(value=>{
    const [name,use,feature]=descriptions[value]
    const button=document.createElement('button')
    button.type='button'
    button.value=value
    const pc=value==='tiff'||value==='btf'
    button.innerHTML=`<span>${name}</span><span>.${value}</span><span>${use}</span><span>${feature}</span>`
    button.setAttribute('aria-label',`${name} .${value}、${use}、${feature}`)
    if(pc&&!desktop){
      button.className='pc-only'
      button.dataset.prompt=name+' 保存'
    }else{
      button.onclick=()=>{choose(value);dialog.close()}
    }
    options.append(button)
    return {button,value,pc}
  })
  return (current:Format,local:boolean)=>{
    for(const {button,value,pc} of buttons){
      button.setAttribute('aria-pressed',String(value===current))
      button.disabled=pc&&desktop&&!local
      const note=button.disabled?'ローカル画像専用':pc&&!desktop?'パソコン版専用':''
      button.title=note
      button.lastElementChild!.textContent=note||descriptions[value][2]
    }
    dialog.showModal()
    const selected=dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]')!
    selected.focus()
    selected.scrollIntoView({block:'nearest',inline:'nearest'})
  }
}
