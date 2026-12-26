import { Calibration, rememberCorrection, savedCorrection } from './calibration'
import { usePrintForm } from './use-print-form'
import { usePrintOutput, type Props } from './use-print-output'
import { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { BackendAdapter } from '../../core'
import type { Edit } from '../../core/edit'
import type { Raster } from '../../core/raster'
import { useSplitMessages } from './site/messages'
import controls from '../controls.css?inline'
import css from './print.css?inline'

function PrintDialog(props:Props){
  const {dialog}=props
  const t=useSplitMessages()
  const settings=useRef<HTMLFieldSetElement>(null)
  const previousScroll=useRef(0)
  const [calibrating,calibrate]=useState(false)
  const [correction,setCorrection]=useState(savedCorrection)
  const {options,worksheet,sheet,mode,renderSettings}=usePrintForm(correction)
  const {width,height}=options
  const {working,error,loading,frame,go,index,total,plan,hint,reference,save}=usePrintOutput(props,options,calibrating)
  useLayoutEffect(()=>{
    if(!calibrating&&settings.current)settings.current.scrollLeft=previousScroll.current
  },[calibrating])
  function adjust(download:boolean){
    previousScroll.current=settings.current?.scrollLeft??0
    calibrate(true)
    if(download)void reference()
  }
  const calibration=<div className="calibration-buttons">
    <button className="calibrate" onClick={()=>adjust(true)}><span>寸法調節</span></button>
    <button className="edit-correction" onClick={()=>adjust(false)} title="方眼を保存せず補正率を変更"><span>補正率　{correction.toFixed(2)}%</span></button>
  </div>
  return <>
    <header>
      <button className="close" onClick={()=>dialog.close()} aria-label="閉じる">×</button>
      <div className="tabs" inert={!!working||calibrating}>
        <button aria-pressed={!worksheet} onClick={()=>{sheet(false);go(0)}}><span>{t.tabPrint}</span></button>
        <button aria-pressed={worksheet} onClick={()=>{sheet(true);go(0)}}><span>{t.tabWorksheet}</span></button>
      </div>
      <button className="pdf" disabled={calibrating||!!plan.error||!!working} onClick={save}><span>PDF を保存</span></button>
    </header>
    <main className="himotoku">
      <fieldset ref={settings} key={calibrating?"calibration":String(worksheet)} disabled={!!working} aria-label="印刷設定" onWheel={e=>{
        if(e.ctrlKey||e.deltaX||!e.deltaY)return
        e.currentTarget.scrollLeft-=e.deltaY
      }}>
        {calibrating?<Calibration width={width} height={height} current={correction} fit={!worksheet&&mode==='fit'}
          download={reference} cancel={()=>calibrate(false)} apply={n=>{
            setCorrection(n);rememberCorrection(n);calibrate(false);go(0)
          }}/>:renderSettings(calibration)}
      </fieldset>
      <section aria-label="印刷プレビュー">
        <span role="status">{error||working||(!calibrating&&plan.error)||(loading?'プレビューを作成中':hint)}</span>
        <div className="summary">{width} × {height} mm　{calibrating?'基準方眼':plan.error?'':total+' 枚'}</div>
        <div className="frame" ref={frame} aria-busy={loading}/>
        {!calibrating&&<div className="pager">
          <button disabled={!index||!!working} onClick={()=>go(index-1)}><span>前へ</span></button>
          <span>{index+1} / {total}</span>
          <button disabled={index+1>=total||!!working} onClick={()=>go(index+1)}><span>次へ</span></button>
        </div>}
      </section>
    </main>

  </>
}

export function showPrint(dialog:HTMLDialogElement,image:Raster,edit:Edit,backend:BackendAdapter){
  if(dialog.open)return
  const host=dialog.firstElementChild!
  const shadow=host.shadowRoot??host.attachShadow({mode:'open'})
  const root=createRoot(shadow)
  const controller=new AbortController()
  dialog.returnValue=''
  dialog.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p')e.preventDefault()
  }
  dialog.onclose=()=>{
    controller.abort()
    root.unmount()
    dialog.onclose=null
    backend.settingsPage?.(false)
  }
  root.render(<><style>{controls+css}</style><PrintDialog {...{image,edit,backend,dialog,signal:controller.signal}}/></>)
  dialog.showModal()
  backend.settingsPage?.(true)
}
