import {preferences} from '../preferences'
import {useState} from 'react'
import LengthInput from './site/_components/LengthInput'
import { fitsGrid } from './grid'
export { fitsGrid, gridLines, edgeTicks, gridPreview, gridPDF } from './grid'

const key='himotoku.print.correction'
export function validPercent(n:number){return n>=50&&n<=200}
export function savedCorrection(){
  try{
    const n=Number(preferences.getItem(key))
    if(validPercent(n))return n
  }catch{}
  return 100
}
export function rememberCorrection(n:number){
  try{preferences.setItem(key,String(n))}catch{}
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
