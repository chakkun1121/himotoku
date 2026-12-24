import { mountFormatPicker } from '../../packages/ui/format-picker'
import type { Format } from '../../packages/core/edit'
import '../../packages/ui/viewer.css'
import { button, slider, textBox } from '../../packages/ui/controls'
import { mountRatioPicker, ratioPicker } from '../../packages/ui/ratio-picker'

const preview=document.querySelector<HTMLElement>('#preview')!
const stories = [
  {id:'format',name:'保存形式',html:button('format','PNG'),mount:(root:HTMLElement)=>{
    const trigger=root.querySelector<HTMLButtonElement>('.format')!
    let format:Format='png'
    const show=mountFormatPicker(root,true,value=>{
      format=value
      trigger.querySelector('span')!.textContent=value==='btf'?'BigTIFF':value.toUpperCase()
    })
    trigger.onclick=()=>show(format,true)
  }},
  {id:'ratio', name:'縦横比', html:ratioPicker, mount:mountRatioPicker},
  {id:'angle', name:'傾き', html:slider('angle','角度',-5,5,.01,0)},
  {id:'degrees', name:'数値', html:textBox('degrees','角度')},
  {id:'address', name:'URL', html:textBox('address','画像の場所','url')},
  {id:'action', name:'ボタン', html:button('cut','切り抜く')},
]
const links=stories.map(({id,name})=>{
  const a=document.createElement('a')
  a.href='#'+id
  a.textContent=name
  document.querySelector('header')!.append(a)
  return a
})
function render(){
  const story=stories.find(item=>'#'+item.id===location.hash)??stories[0]
  links.forEach(a=>a.toggleAttribute('aria-current',a.hash==='#'+story.id))
  preview.innerHTML=story.html
  story.mount?.(preview)
}
const night=document.querySelector<HTMLInputElement>('#night')!
night.onchange=()=>preview.classList.toggle('night',night.checked)
window.addEventListener('hashchange',render)
render()
