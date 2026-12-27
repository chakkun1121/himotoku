export function updateNotice() {
  const panel=document.createElement('div')
  panel.className='update-notice'
  panel.innerHTML='<span role="status"></span><button><span></span></button><button><span>あとで</span></button>'
  const [action,later]=panel.querySelectorAll('button')
  let dismissed=''
  let current=''
  later.onclick=()=>{dismissed=current;panel.remove()}
  return {
    clear:()=>panel.remove(),
    show(tag:string,message:string,label:string,run:()=>void){
      current=tag+message
      if(dismissed===current)return
      panel.querySelector('span')!.textContent=message+' '+tag
      action.firstChild!.textContent=label
      action.onclick=run
      document.querySelector('main')!.append(panel)
    }
  }
}
