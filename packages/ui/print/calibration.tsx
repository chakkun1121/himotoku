import {useState} from 'react'
import LengthInput from './site/_components/LengthInput'

const key='himotoku.print.correction'
export function validPercent(n:number){return n>=50&&n<=200}
export function savedCorrection(){
  try{
    const n=Number(localStorage.getItem(key))
    if(validPercent(n))return n
  }catch{}
  return 100
}
export function rememberCorrection(n:number){
  try{localStorage.setItem(key,String(n))}catch{}
}

export function fitsGrid(width:number,height:number){
  return [width,height].every(n=>n>=110&&n<=1200)
}

export function* gridLines(width:number,height:number){
  // Place the origin at the centre. Partial cells continue to the edges.
  for(let i=1-Math.ceil(width/20);i<width/20;i++){
    const x=width/2+i*10
    yield [x,0,x,height]
  }
  for(let i=1-Math.ceil(height/20);i<height/20;i++){
    const y=height/2+i*10
    yield [0,y,width,y]
  }
}

// The first visible tick reveals how far the print driver clips the PDF.
export function* edgeTicks(width:number,height:number){
  const cx=width/2,cy=height/2
  for(let d=1;d<=20;d++){
    const half=d%5===0?5:2.5
    for(const x of [d,width-d]){
      yield {line:[x,cy-half,x,cy+half] as const,x,y:cy-7,d}
    }
    for(const y of [d,height-d]){
      yield {line:[cx-half,y,cx+half,y] as const,x:cx+8,y,d}
    }
  }
}

function frames(width:number,height:number){
  // The outer stroke is wholly inside the page. The inner stroke centres are 100 mm apart.
  return [[(width-100)/2,(height-100)/2,100,100,.5],[.5,.5,width-1,height-1,1]]
}

export function gridPreview(width:number,height:number){
  const canvas=document.createElement('canvas')
  const density=1200/Math.max(width,height)
  canvas.width=Math.round(width*density)
  canvas.height=Math.round(height*density)
  const ctx=canvas.getContext('2d')!
  ctx.scale(density,density)
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  ctx.lineWidth=Math.max(.15,1/density)
  ctx.strokeStyle='#999'
  for(const [x1,y1,x2,y2] of gridLines(width,height)){
    ctx.beginPath()
    ctx.moveTo(x1,y1)
    ctx.lineTo(x2,y2)
    ctx.stroke()
  }
  ctx.strokeStyle='#000'
  for(const [x,y,w,h,stroke] of frames(width,height)){
    ctx.lineWidth=Math.max(stroke,1/density)
    ctx.strokeRect(x,y,w,h)
  }
  ctx.lineWidth=Math.max(.16,1/density)
  ctx.fillStyle='#000'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.font='2.47px sans-serif'
  for(const {line,x,y,d} of edgeTicks(width,height)){
    ctx.beginPath()
    ctx.moveTo(line[0],line[1])
    ctx.lineTo(line[2],line[3])
    ctx.stroke()
    if(d%5===0)ctx.fillText(String(d),x,y)
  }
  return canvas
}

// The reference sheet always uses PDF millimetres, never the current correction.
export async function* gridPDF(width:number,height:number){
  const {jsPDF}=await import('jspdf')
  const pdf=new jsPDF({unit:'mm',format:[width,height],orientation:width>height?'landscape':'portrait'})
  pdf.setDrawColor(153)
  for(const [x1,y1,x2,y2] of gridLines(width,height)){
    pdf.line(x1,y1,x2,y2)
  }
  pdf.setDrawColor(0)
  for(const [x,y,w,h,stroke] of frames(width,height)){
    pdf.setLineWidth(stroke)
    pdf.rect(x,y,w,h)
  }
  pdf.setLineWidth(.16)
  pdf.setFontSize(7)
  for(const {line,x,y,d} of edgeTicks(width,height)){
    pdf.line(...line)
    if(d%5===0)pdf.text(String(d),x,y,{align:'center',baseline:'middle'})
  }
  yield new Uint8Array(pdf.output('arraybuffer'))
}

type Props={width:number,height:number,current:number,fit:boolean,
  download:()=>void,apply:(n:number)=>void,cancel:()=>void}
export function Calibration({width,height,current,fit,download,apply,cancel}:Props){
  const [measured,measure]=useState(Number((10000/current).toFixed(2)))
  const [draft,setDraft]=useState<string|null>(null)
  const [percent,setPercent]=useState(current)
  const ready=fitsGrid(width,height)
  return <div className="calibration space-y-4">
    <div>
      <strong>寸法調節の手順</strong>
      <p>一　作品と同じ用紙・向き・倍率・余白の設定で方眼を印刷します。</p>
      <p>二　四辺の目盛りは紙端から 1 mm 刻みです。太枠が欠けたら「印刷可能領域に合わせる」などで試し直してください。</p>
      <p>三　中央の正方形の一辺を、線の中心から中心まで定規で測ります。実測値を入力して「適用」を押します。</p>
      <button className="grid-pdf" disabled={!ready} onClick={download}><span>方眼を再保存</span></button>
      {!ready&&<p>用紙は縦横とも 110〜1200 mm にしてください。</p>}
    </div>
    <div>
      <label className="block">実測した一辺（mm）
        <LengthInput minMm={50} maxMm={200} valueMm={measured} className="measured"
          onChangeMm={n=>{measure(n);setPercent(n>0?10000/n:0)}}/>
      </label>
      <p>基準は 100 mm。補正率は縦横共通です。</p>
    </div>
    <div>
      <label className="block">補正率（%）
        <span className="vertical-control length">
          <input className="correction" type="number" min="50" max="200" step="0.0001"
            value={draft??(percent?Number(percent.toFixed(4)):'')} onBlur={()=>setDraft(null)}
            onChange={e=>{setDraft(e.currentTarget.value);setPercent(Number(e.currentTarget.value))}}/>
        </span>
      </label>
      <p>{validPercent(percent)?'補正率は次回も使用します。プリンターを替えたら再調整してください。':'補正率を 50〜200% にしてください。'}</p>
      {fit&&<p>実寸指定とワークシートに適用します。自動縮尺には適用しません。</p>}
    </div>
    <div className="flex">
      <button className="apply" disabled={!validPercent(percent)} onClick={()=>apply(percent)}><span>適用</span></button>
      <button onClick={()=>apply(100)}><span>補正を解除</span></button>
      <button onClick={cancel}><span>戻る</span></button>
    </div>
  </div>
}
