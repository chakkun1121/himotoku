import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { BackendAdapter } from '../../core'
import type { Edit } from '../../core/edit'
import type { Raster } from '../../core/raster'
import { layout, preview, printPDF } from './pages'
import PrintSettings from './site/_components/PrintSettings'
import WorksheetSettings from './site/_components/WorksheetSettings'
import LengthInput from './site/_components/LengthInput'
import { CONFIG } from './site/constants'
import type { PaperSize, PaperOrientation, PrintMode, WsColorMode, WsMemoStyle } from './site/types'
import { useSplitMessages } from './site/messages'
import css from './print.css?inline'

type Props={image:Raster,edit:Edit,backend:BackendAdapter,dialog:HTMLDialogElement,signal:AbortSignal}
function PrintDialog({image,edit,backend,dialog,signal}:Props){
  const t=useSplitMessages()
  const [worksheet,sheet]=useState(false)
  const [size,setSize]=useState<PaperSize>('a4')
  const [orientation,orient]=useState<PaperOrientation>('landscape')
  const [cw,setW]=useState(210),[ch,setH]=useState(297)
  const [rows,setRows]=useState(1),[overlap,setOverlap]=useState(5)
  const [mode,setMode]=useState<PrintMode>('fit')
  const [real,setReal]=useState(210),[percent,setPercent]=useState(100)
  const [filter,setFilter]=useState(false)
  const [brightness,setBrightness]=useState(CONFIG.defaultFilter.brightness)
  const [contrast,setContrast]=useState(CONFIG.defaultFilter.contrast)
  const [saturation,setSaturation]=useState(CONFIG.defaultFilter.saturate)
  const [color,setColor]=useState<WsColorMode>('mono')
  const [memo,setMemo]=useState<WsMemoStyle>('dots')
  const [wb,setWB]=useState(1),[wc,setWC]=useState(1),[opacity,setOpacity]=useState(.7)
  const [page,go]=useState(0),[working,work]=useState(''),[error,fail]=useState('')
  const [loading,load]=useState(true)
  const frame=useRef<HTMLDivElement>(null)
  const paper={paperSize:size,paperChoices:CONFIG.paperChoices.ja,onPaperSizeChange:setSize,
    customWidthMm:cw,customHeightMm:ch,onCustomWidthChange:setW,onCustomHeightChange:setH,
    onCustomSizeBlur:()=>{}}
  const {w,h}=size==='custom'?{w:cw,h:ch}:CONFIG.paperDimensions[size]
  const landscape=size!=='custom'&&(worksheet||orientation==='landscape')
  const [width,height]=landscape?[h,w]:[w,h]
  const band=height/rows
  const options={width,height,rows:worksheet?1:rows,overlap,worksheet,dots:memo==='dots',
    imageHeight:worksheet?CONFIG.worksheetImageHeightMm:mode==='real'?real*percent/100:band,
    brightness:worksheet?wb:filter?brightness:1,contrast:worksheet?wc:filter?contrast:1,
    saturation:worksheet?Number(color==='color'):filter?saturation:1,opacity:worksheet?opacity:1}
  const plan=layout(edit,options)
  const total=plan.grid.totalPages,index=Math.min(page,total-1)
  const key=JSON.stringify(options)
  useEffect(()=>{
    const controller=new AbortController()
    const target=frame.current!
    fail('')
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
  },[key,index,image])
  async function save(){
    if(plan.error||working||signal.aborted)return
    work('保存先を確認中')
    fail('')
    try{
      if(await backend.download('pdf',printPDF(image,edit,plan,work,signal))&&!signal.aborted)dialog.close('saved')
    }catch(e){if(!signal.aborted)fail(String(e))}
    finally{work('')}
  }
  return <>
    <header>
      <h1>印刷用 PDF</h1>
      <button className="close" onClick={()=>dialog.close()} aria-label="閉じる">×</button>
    </header>
    <main>
      <fieldset disabled={!!working}>
        <div className="tabs">
          <button aria-pressed={!worksheet} onClick={()=>{sheet(false);go(0)}}>{t.tabPrint}</button>
          <button aria-pressed={worksheet} onClick={()=>{sheet(true);go(0)}}>{t.tabWorksheet}</button>
        </div>
        {worksheet?<WorksheetSettings paper={paper} memoHeightMm={Math.max(0,(height-CONFIG.worksheetImageHeightMm)/2)}
          wsColorMode={color} onWsColorModeChange={setColor} wsBrightness={wb} onWsBrightnessChange={setWB}
          wsContrast={wc} onWsContrastChange={setWC} wsOpacity={opacity} onWsOpacityChange={setOpacity}
          wsMemoStyle={memo} onWsMemoStyleChange={setMemo}/>:
          <PrintSettings paper={paper} paperOrientation={orientation} onPaperOrientationChange={orient}
            rows={rows} onRowsChange={setRows} currentRowHeightMm={band} printMode={mode} onPrintModeChange={setMode}
            realHeightMm={real} onRealHeightMmChange={setReal} scaleOffset={percent} onScaleOffsetChange={setPercent}
            applyFilter={filter} onApplyFilterChange={setFilter} brightness={brightness} onBrightnessChange={setBrightness}
            contrast={contrast} onContrastChange={setContrast} saturate={saturation} onSaturateChange={setSaturation}/>}
        <label className="block font-bold">{t.overlap('mm')}
          <LengthInput minMm={0} valueMm={overlap} onChangeMm={setOverlap} className="overlap"/>
        </label>
      </fieldset>
      <section aria-label="印刷プレビュー">
        <div className="summary">{width} × {height} mm　{plan.error?'':total+' 枚'}</div>
        <div className="frame" ref={frame} aria-busy={loading}/>
        <div className="pager">
          <button disabled={!index||!!working} onClick={()=>go(index-1)}>前へ</button>
          <span>{index+1} / {total}</span>
          <button disabled={index+1>=total||!!working} onClick={()=>go(index+1)}>次へ</button>
        </div>
      </section>
    </main>
    <footer>
      <span role="status">{plan.error||error||working||(loading?'プレビューを作成中':'印刷時の倍率は 100% に設定してください。')}</span>
      <button className="pdf" disabled={!!plan.error||!!working} onClick={save}>PDF を保存</button>
    </footer>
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
  root.render(<><style>{css}</style><PrintDialog {...{image,edit,backend,dialog,signal:controller.signal}}/></>)
  dialog.showModal()
  backend.settingsPage?.(true)
}
