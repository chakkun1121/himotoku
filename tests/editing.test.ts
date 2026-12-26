import { expect, test } from 'bun:test'
import { excludePages, join, level, original, selection, selectedArea } from '../packages/core/edit'
import {handleAt, resizeArea} from '../packages/ui/crop-frame'

test('連結からの除外は元の倍率と隣接区間を保ち、新しい境界だけ重なりを解除する',()=>{
  const pages=[100,200,300,400,500].map(n=>({naturalWidth:n,naturalHeight:n}))
  const originalImage=join(pages,[[1,0],[2,0],[3,0],[4,-6]])
  const {image,edit}=excludePages(originalImage,new Set([0,2]),original(originalImage))
  expect(image.layers!.map(l=>l.image)).toEqual([pages[1],pages[3],pages[4]])
  expect(image.seams).toEqual([[0,0],[4,-6]])
  expect(edit).toEqual({x:0,y:0,w:296,h:106,angle:0})
  expect(originalImage.layers!.length).toBe(5)
  expect(()=>excludePages(image,new Set([0,1,2]),edit)).toThrow('一枚以上')
})
test('連結の先頭は右端、重なりと上下差は各継ぎ目で調整', () => {
  const a = {naturalWidth:100,naturalHeight:50}
  const b = {naturalWidth:300,naturalHeight:100}
  const strip = join([a,b],[[10,-3]])
  expect(strip.naturalWidth).toBe(240)
  expect(strip.naturalHeight).toBe(53)
  expect(strip.layers?.map(l=>[l.x,l.y])).toEqual([[140,3],[0,0]])
})

test('水平補正はクリック順に依存せず、切り抜きは原寸座標を保持', () => {
  const a={x:2,y:3}, b={x:5,y:6}
  expect(level(a,b)).toBe(-45)
  expect(level(b,a)).toBe(-45)
  const edit=original({naturalWidth:12,naturalHeight:24})
  expect(selection(edit,b,a)).toEqual({x:2,y:3,w:3,h:3,angle:0})
})

test('SNS 用の選択範囲は逆方向や余白からのドラッグでも原寸比を保つ',()=>{
  const area={x:12,y:33,w:300,h:240,angle:1}
  expect(selectedArea(area,{x:310,y:240},{x:17,y:70},'4:5')).toEqual({x:176,y:103,w:136,h:170,angle:1})
  for(const ratio of ['1:1','9:16','16:9','3:4']){
    const [w,h]=ratio.split(':').map(Number)
    const box=selectedArea(area,{x:-1,y:10},{x:228,y:300},ratio)
    expect(box.w*h).toBe(box.h*w)
    expect(box.x).toBe(12)
    expect(box.y+box.h).toBeLessThanOrEqual(273)
  }
})

test('切り取り枠の辺と角をつかみ、切り抜き後の原寸座標で調節する',()=>{
  const edit={x:30,y:20,w:500,h:400,angle:2}
  const box={x:130,y:120,w:160,h:200,angle:2}
  expect(handleAt(box,{x:290,y:220},10)).toEqual({x:1,y:0})
  expect(handleAt(box,{x:290,y:120},10)).toEqual({x:1,y:-1})
  expect(handleAt(box,{x:200,y:200},10)).toBeUndefined()
  const resize=(x:-1|0|1,y:-1|0|1,dx:number,dy:number,r='')=>
    selectedArea(edit,...resizeArea(edit,box,{x,y},{x:dx,y:dy},r),r)
  expect(resize(1,0,20,15)).toEqual({...box,w:180})
  expect(resize(-1,-1,-300,-400)).toEqual({...box,x:30,y:20,w:260,h:300})
  expect(resize(0,1,20,50,'4:5')).toEqual({...box,x:110,w:200,h:250})
  expect(resize(-1,0,-800,0,'4:5')).toEqual({...box,x:30,y:58,w:260,h:325})
  expect(resize(1,1,-800,-800,'4:5')).toEqual({...box,w:4,h:5})
})

test('右の二枚を基準にして、左の全画像を同じ量だけ動かす',()=>{
  const pages=[100,120,150,80,95].map((naturalWidth,i)=>({naturalWidth,naturalHeight:i===1?50:100}))
  const positions=(overlap:number,dy:number)=>{
    const {layers}=join(pages,[[10,-3],[overlap,dy],[12,5],[7,-1]])
    return layers!.map(l=>[l.x-layers![0].x,l.y-layers![0].y])
  }
  for(const [dx,dy] of [[-15,4],[7,-9]]){
    const old=positions(5,0)
    expect(positions(5+dx,dy)).toEqual(old.map(([x,y],i)=>i<2?[x,y]:[x+dx,y+dy]))
  }
})
