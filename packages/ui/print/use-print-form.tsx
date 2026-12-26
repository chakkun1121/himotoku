import { useState, type ReactNode } from 'react'
import { Choice } from './choice'
import PrintSettings from './site/_components/PrintSettings'
import WorksheetSettings from './site/_components/WorksheetSettings'
import LengthInput from './site/_components/LengthInput'
import { CONFIG } from './site/constants'
import type { PaperSize, PaperOrientation, PrintMode, WsColorMode, WsMemoStyle } from './site/types'
import { useSplitMessages } from './site/messages'

export function usePrintForm(correction:number){
  const t=useSplitMessages()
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

  function renderSettings(calibration:ReactNode){
    return <>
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
    </>
  }
  return { options, worksheet, sheet, mode, renderSettings }
}
