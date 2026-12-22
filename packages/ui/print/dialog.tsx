import {Calibration, fitsGrid, gridPreview, gridPDF, rememberCorrection, savedCorrection} from './calibration'
import { Choice } from './choice'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { BackendAdapter } from '../../core'
import type { Edit } from '../../core/edit'
import type { Raster } from '../../core/raster'
import { layout, pageEdges, preview, printPDF } from './pages'
import PrintSettings from './site/_components/PrintSettings'
import WorksheetSettings from './site/_components/WorksheetSettings'
import LengthInput from './site/_components/LengthInput'
import { CONFIG } from './site/constants'
import type { PaperSize, PaperOrientation, PrintMode, WsColorMode, WsMemoStyle } from './site/types'
import { useSplitMessages } from './site/messages'
import controls from '../controls.css?inline'
import css from './print.css?inline'

type Props={image:Raster,edit:Edit,backend:BackendAdapter,dialog:HTMLDialogElement,signal:AbortSignal}
function PrintDialog({image,edit,backend,dialog,signal}:Props){
  const t=useSplitMessages()
  const settings=useRef<HTMLFieldSetElement>(null)
  const previousScroll=useRef(0)
  const [calibrating,calibrate]=useState(false)
  const [correction,setCorrection]=useState(savedCorrection)
  const [worksheet,sheet]=useState(false)
  const [size,setSize]=useState<PaperSize>('a4')
  const [orientation,orient]=useState<PaperOrientation>('landscape')
  const [cw,setW]=useState(210),[ch,setH]=useState(297)
  const [sheetHeight,setSheetHeight]=useState<number>(CONFIG.worksheetImageHeightMm)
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
  const landscape=size!=='custom'&&orientation==='landscape'
  const [width,height]=landscape?[h,w]:[w,h]
  const band=height/rows
  const factor=worksheet||mode==='real'?correction/100:1
  const options={factor,width,height,rows:worksheet?1:rows,overlap,worksheet,dots:memo==='dots',
    imageHeight:worksheet?sheetHeight:mode==='real'?real*percent/100:band,
    brightness:worksheet?wb:filter?brightness:1,contrast:worksheet?wc:filter?contrast:1,
    saturation:worksheet?Number(color==='color'):filter?saturation:1,opacity:worksheet?opacity:1}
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
  },[key,index,image,calibrating])
  useLayoutEffect(()=>{
    if(!calibrating&&settings.current)settings.current.scrollLeft=previousScroll.current
  },[calibrating])
  async function reference(){
    if(working||signal.aborted||!fitsGrid(width,height))return
    work('方眼を保存中')
    fail('')
    try{await backend.download('pdf',gridPDF(width,height))}
    catch(e){if(!signal.aborted)fail(String(e))}
    finally{work('')}
  }
  function adjust(download:boolean){
    previousScroll.current=settings.current?.scrollLeft??0
    calibrate(true)
    if(download)void reference()
  }
  const calibration=<div className="calibration-buttons">
    <button className="calibrate" onClick={()=>adjust(true)}><span>寸法調節</span></button>
    <button className="edit-correction" onClick={()=>adjust(false)} title="方眼を保存せず補正率を変更"><span>補正率　{correction.toFixed(2)}%</span></button>
  </div>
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
          }}/>:<>
        {worksheet?<WorksheetSettings paper={paper}
          wsColorMode={color} onWsColorModeChange={setColor} wsBrightness={wb} onWsBrightnessChange={setWB}
          wsContrast={wc} onWsContrastChange={setWC} wsOpacity={opacity} onWsOpacityChange={setOpacity}
          wsMemoStyle={memo} onWsMemoStyleChange={setMemo}>
          {size!=='custom'&&<label className="block font-bold">{t.orientation}
            <Choice><select value={orientation} onChange={e=>orient(e.target.value as PaperOrientation)}>
              <option value="landscape">{t.landscape}</option>
              <option value="portrait">{t.portrait}</option>
            </select></Choice>
          </label>}
          <div>
            <label className="block font-bold">画像の高さ（mm）
              <LengthInput minMm={0} maxMm={height} valueMm={sheetHeight} onChangeMm={setSheetHeight} className="sheet-height"/>
            </label>
            <p>上下の余白　各 {Math.max(0,(height-sheetHeight*factor)/2).toFixed(1)} mm</p>
          </div>
          {calibration}
        </WorksheetSettings>:
          <PrintSettings calibration={calibration} paper={paper} paperOrientation={orientation} onPaperOrientationChange={orient}
            rows={rows} onRowsChange={setRows} currentRowHeightMm={band} printMode={mode} onPrintModeChange={setMode}
            realHeightMm={real} onRealHeightMmChange={setReal} scaleOffset={percent} onScaleOffsetChange={setPercent}
            applyFilter={filter} onApplyFilterChange={setFilter} brightness={brightness} onBrightnessChange={setBrightness}
            contrast={contrast} onContrastChange={setContrast} saturate={saturation} onSaturateChange={setSaturation}/>}
        <label className="block font-bold">{t.overlap('mm')}
          <LengthInput minMm={0} valueMm={overlap} onChangeMm={setOverlap} className="overlap"/>
        </label>
        </>}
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
