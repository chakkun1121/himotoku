import { useRef, useEffect, useState } from 'react'
import { fitsGrid, gridPreview, gridPDF } from './grid'
import type { BackendAdapter } from '../../core'
import type { Edit } from '../../core/edit'
import type { Raster } from '../../core/raster'
import { layout, pageEdges, preview, printPDF, type PrintOptions } from './pages'

export type Props={image:Raster,edit:Edit,backend:BackendAdapter,dialog:HTMLDialogElement,signal:AbortSignal}

export function usePrintOutput({image,edit,backend,dialog,signal}:Props,options:PrintOptions,calibrating:boolean){
  const {width,height}=options
  const [page,go]=useState(0),[working,work]=useState(''),[error,fail]=useState('')
  const [loading,load]=useState(true)
  const frame=useRef<HTMLDivElement>(null)
  const plan=layout(edit,options)
  const total=plan.grid.totalPages,index=Math.max(0,Math.min(page,total-1))
  const sides=calibrating||plan.error?'':Array.from(pageEdges(plan,index).keys()).join('・')
  const hint=sides?`赤い破線（${sides}）は紙端です。試し刷りで欠けを確認してください。`:'方眼と作品は同じ設定で印刷してください。'
  const key=JSON.stringify(options)
  useEffect(()=>{
    const controller=new AbortController()
    const target=frame.current!
    fail('')
    if(calibrating){
      target.replaceChildren()
      if(fitsGrid(width,height))target.append(gridPreview(width,height))
      load(false)
      return
    }
    if(plan.error){target.replaceChildren();load(false);return}
    load(true)
    const timer=setTimeout(()=>{
      preview(image,edit,plan,index,controller.signal).then(canvas=>{
        if(controller.signal.aborted)return
        target.replaceChildren(canvas)
        load(false)
      }).catch(e=>{if(!controller.signal.aborted){load(false);fail(String(e))}})
    },120)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[key,index,image,edit,calibrating])
  async function reference(){
    if(working||signal.aborted||!fitsGrid(width,height))return
    work('方眼を保存中')
    fail('')
    try{await backend.download('pdf',gridPDF(width,height))}
    catch(e){if(!signal.aborted)fail(String(e))}
    finally{work('')}
  }
  async function save(){
    if(plan.error||working||signal.aborted)return
    work('保存先を確認中')
    fail('')
    try{
      if(await backend.download('pdf',printPDF(image,edit,plan,work,signal))&&!signal.aborted)dialog.close('saved')
    }catch(e){if(!signal.aborted)fail(String(e))}
    finally{work('')}
  }
  return { working,error,loading,frame,go,index,total,plan,hint,reference,save }
}
