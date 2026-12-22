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

function* gridLines(width:number,height:number){
  const x=(width-100)/2,y=(height-100)/2
  for(let d=0;d<=100;d+=10){
    const shade=d%100===0?0:153
    yield [x+d,y,x+d,y+100,shade]
    yield [x,y+d,x+100,y+d,shade]
  }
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
  for(const [x1,y1,x2,y2,shade] of gridLines(width,height)){
    ctx.strokeStyle=shade?'#999':'#000'
    ctx.beginPath()
    ctx.moveTo(x1,y1)
    ctx.lineTo(x2,y2)
    ctx.stroke()
  }
  return canvas
}

// The reference sheet always uses PDF millimetres, never the current correction.
export async function* gridPDF(width:number,height:number){
  const {jsPDF}=await import('jspdf')
  const pdf=new jsPDF({unit:'mm',format:[width,height],orientation:width>height?'landscape':'portrait'})
  for(const [x1,y1,x2,y2,shade] of gridLines(width,height)){
    pdf.setDrawColor(shade)
    pdf.line(x1,y1,x2,y2)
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
      <strong>印刷寸法の補正</strong>
      <p>方眼を等倍で印刷し、外枠の線の中心から反対側の線の中心までを定規で測ります。</p>
      <button className="grid-pdf" disabled={!ready} onClick={download}><span>10 cm 方眼を保存</span></button>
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
