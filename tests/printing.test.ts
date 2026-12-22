import {expect,test} from 'bun:test'
import {layout, type PrintOptions} from '../packages/ui/print/pages'
import {getSliceCell} from '../packages/core/printing'

const image={w:2400,h:120,x:0,y:0,angle:0}
const sheet:PrintOptions={
  width:297,height:210,rows:1,imageHeight:100,worksheet:true,dots:true,
  overlap:5,brightness:1,contrast:1,saturation:0,opacity:.7
}
test('ワークシートは右端から7枚、上下に55mmずつのメモ欄',()=>{
  const {grid,source,scale,band,error}=layout(image,sheet)
  expect(error).toBe('')
  expect(grid.totalPages).toBe(7)
  const first=getSliceCell(grid,source,0)!
  expect(first.sX+first.sW).toBeCloseTo(image.w)
  expect((band-first.sH*scale)/2).toBeCloseTo(55)
  expect(getSliceCell(grid,source,6)?.sX).toBe(0)
})
test('メモ欄のない用紙、負ののりしろ、過大な分割を保存前に拒否',()=>{
  for(const change of [{height:100},{width:0},{overlap:-1},{overlap:210},{imageHeight:1e8,worksheet:false}]){
    expect(layout(image,{...sheet,...change}).error).toBeTruthy()
  }
  expect(layout(image,{...sheet,worksheet:false,rows:2,imageHeight:220}).grid.totalSlicesY).toBe(3)
})
test('縦向きA4と高さ90mmの任意用紙でも指定した画像高で中央に配置',()=>{
  for(const [width,height,imageHeight] of [[210,297,80],[250,90,60]]){
    const {grid,source,scale,band,error}=layout(image,{...sheet,width,height,imageHeight})
    expect(error).toBe('')
    const first=getSliceCell(grid,source,0)!
    expect((band-first.sH*scale)/2).toBeCloseTo((height-imageHeight)/2)
    expect(grid.totalPages).toBe(Math.ceil(imageHeight*20/(width-sheet.overlap)))
  }
})
test('実測98mmなら作品・のりしろを同じ割合で補正し、用紙寸法は維持',()=>{
  const plan=layout(image,{...sheet,factor:100/98})
  expect(plan.options.height).toBe(210)
  expect(plan.scale*image.h*.98).toBeCloseTo(100)
  expect(plan.options.overlap*.98).toBeCloseTo(5)
  expect(layout(image,{...sheet,imageHeight:209,factor:100/98}).error).toBeTruthy()
})

test('試し刷り用の方眼は縦横とも紙端まで続き、中央から10mm刻み',async()=>{
  const {gridLines}=await import('../packages/ui/print/calibration')
  const aligned=(d:number)=>Math.abs(d-10*Math.round(d/10))<1e-8
  for(const [w,h] of [[297,210],[210,297],[200,300],[123.5,185.1]]){
    const lines=[...gridLines(w,h)]
    const vertical=lines.filter(([x,,end])=>x===end)
    const horizontal=lines.filter(([,y,,end])=>y===end)
    expect(vertical.every(([x,y,,end])=>y===0&&end===h&&aligned(x-w/2))).toBe(true)
    expect(horizontal.every(([x,y,end])=>x===0&&end===w&&aligned(y-h/2))).toBe(true)
    expect(vertical.length).toBe(2*Math.ceil(w/20)-1)
    expect(horizontal.length).toBe(2*Math.ceil(h/20)-1)
  }
})

test('紙端の目盛りは四辺とも1〜20 mm、プレビューの警告は作品が接する辺だけ',async()=>{
  const {edgeTicks}=await import('../packages/ui/print/calibration')
  const {pageEdges}=await import('../packages/ui/print/pages')
  const ticks=[...edgeTicks(297,210)]
  expect(ticks.length).toBe(80)
  expect(ticks.slice(-4).map(t=>[t.x,t.y])).toEqual([[20,98],[277,98],[156.5,20],[156.5,190]])
  const plan=layout(image,sheet)
  expect([...pageEdges(plan,0).keys()]).toEqual(['左'])
  expect([...pageEdges(plan,1).keys()]).toEqual(['左','右'])
  const normal=layout(image,{...sheet,worksheet:false,imageHeight:210})
  expect([...pageEdges(normal,1).keys()]).toEqual(['左','右','上','下'])
})
