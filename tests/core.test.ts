import { expect, test } from 'bun:test'
import { Gallery, Viewport, inertia } from '../packages/core'

test('右端から左端まで移動し、リサイズしても進行率を維持', () => {
  const v = new Viewport(800, 400, 10)
  expect(v.x).toBe(-3200)
  v.move(1600)
  v.resize(400, 200)
  expect(v.progress).toBe(.5)
  v.move(2000)
  expect(v.x).toBe(0)
  expect(v.progress).toBe(1)
})
test('カーソル直下の絵を固定', () => {
  const v = new Viewport(800, 400, 10)
  const u = (300 - v.x) / v.w
  v.scale(2, 300, 100)
  expect((300 - v.x) / v.w).toBeCloseTo(u)
  expect(v.y).toBe(-100)
})
test('慣性移動量はフレームレートに依存しない', () => {
  const first = inertia(-2, 10)
  expect(first.distance + inertia(first.speed, 10).distance).toBeCloseTo(inertia(-2, 20).distance)
})

test('横長の単体画像は幅に合わせ、上下中央に置く', () => {
  const v = new Viewport(1075, 720, 3000 / 1148)
  expect(v.x).toBeCloseTo(24)
  expect(v.w).toBeCloseTo(1027)
  expect(v.y * 2 + v.h).toBeCloseTo(720)
  expect(v.range).toBe(0)
  v.resize(1120, 720)
  expect(v.w).toBeCloseTo(1072)
})
test('縦長の単体画像は高さに合わせ、左右中央に置く', () => {
  const v = new Viewport(800, 600, .5)
  expect(v.y).toBe(24)
  expect(v.x).toBe(262)
  expect(v.h).toBe(552)
})
test('縦横比８から絵巻として右端に合わせる', () => {
  const v = new Viewport(800, 600, 8)
  expect(v.isScroll).toBe(true)
  expect(v.h).toBe(600)
  expect(v.x + v.w).toBe(800)
})

test('開いた画像から自然順に前後へ移動し、範囲外は読み込まない', async () => {
  const reads: number[] = []
  const gallery = new Gallery(['場面2.jpg', '場面10.jpg', '場面1.jpg'], async index => {
    reads.push(index)
    return {} as HTMLImageElement
  })
  expect(gallery.start).toBe(1)
  expect((await gallery.at(gallery.start))?.name).toBe('場面2.jpg')
  expect((await gallery.at(gallery.start + 1))?.name).toBe('場面10.jpg')
  expect((await gallery.at(gallery.start - 1))?.name).toBe('場面1.jpg')
  expect(await gallery.at(-1)).toBeUndefined()
  expect(await gallery.at(3)).toBeUndefined()
  expect(reads).toEqual([0, 1, 2])
})

import { visibleTiles } from '../packages/core/raster'
test('巨大画像の右端では見えているタイルだけを列挙する', () => {
  const tiles = visibleTiles({naturalWidth: 222675, naturalHeight: 5209}, .125, 214675, 0, 222675, 5209)
  expect(tiles.length).toBeLessThanOrEqual(6)
  expect(tiles.every(t => t.step === 8 && t.w <= 512 && t.h <= 512 && t.x > 210000)).toBe(true)
  expect(tiles.some(t => t.x + t.w * t.step >= 222675)).toBe(true)
})

import { excludePages, join, level, original, selection } from '../packages/core/edit'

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

test('長い絵巻も両端に余白を残して縮小でき、画面回転後も全体が収まる', () => {
  const v = new Viewport(800, 400, 100)
  v.scale(.001, 400, 200)
  expect(v.zoom).toBeLessThan(.1)
  expect(v.x).toBeCloseTo(24)
  expect(v.x + v.w).toBeCloseTo(776)
  v.resize(400, 800)
  expect(v.x).toBeCloseTo(24)
  expect(v.range).toBe(0)
  v.scale(100, 100, 400)
  v.fit()
  expect(v.w).toBeCloseTo(352)
})

test('二本指の距離で倍率が変わり、静止した指の下の絵はずれない', () => {
  const v = new Viewport(800, 400, 10)
  v.move(1600)
  const fixed = { x: 320, y: 180 }
  const before = (fixed.x - v.x) / v.w
  v.pinch({x:420,y:180}, fixed, {x:520,y:180})
  expect(v.zoom).toBeCloseTo(2)
  expect((fixed.x - v.x) / v.w).toBeCloseTo(before)
  expect((fixed.y - v.y) / v.h).toBeCloseTo(.45)
  v.pinch({x:520,y:180}, fixed, {x:420,y:180})
  expect(v.zoom).toBeCloseTo(1)
  expect(v.offset).toBeCloseTo(1600)
})

test('単体画像は全体が収まった状態でもドラッグでき、全体表示で中央へ戻る', () => {
  const v = new Viewport(900, 600, 1)
  const { x, y } = v
  v.move(140, -80)
  expect([v.x, v.y]).toEqual([x + 140, y - 80])
  v.resize(900, 600)
  expect([v.x, v.y]).toEqual([x + 140, y - 80])
  v.fit()
  expect([v.x, v.y]).toEqual([x, y])
})

test('移動した単体画像もマウス直下を中心にズームし、画面外へ消えない', () => {
  const v = new Viewport(800, 600, 1.5)
  v.move(-70, 60)
  const u = (320 - v.x) / v.w, t = (230 - v.y) / v.h
  v.scale(2, 320, 230)
  expect((320 - v.x) / v.w).toBeCloseTo(u)
  expect((230 - v.y) / v.h).toBeCloseTo(t)
  v.move(1e5, -1e5)
  expect(v.x).toBeLessThan(v.width)
  expect(v.y + v.h).toBeGreaterThan(0)
  v.move(-1e5, 1e5)
  expect(v.x + v.w).toBeGreaterThan(0)
  expect(v.y).toBeLessThan(v.height)
})

import {selectedArea} from '../packages/core/edit'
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

import {displayTiles} from '../packages/core/raster'
test('4K の連続ズームでもネイティブ表示用の中間画像を64タイル以内に収める',()=>{
  const image={source:{id:1,index:0},naturalWidth:220000,naturalHeight:8000}
  const left=513, top=513, right=left+7600, bottom=top+4200
  expect(visibleTiles(image,.505,left,top,right,bottom).length).toBeGreaterThan(64)
  const tiles=displayTiles(image,.505,left,top,right,bottom)
  expect(tiles.length).toBeLessThanOrEqual(64)
  expect(tiles[0].x).toBeLessThanOrEqual(left)
  expect(tiles[0].y).toBeLessThanOrEqual(top)
  const last=tiles.at(-1)!
  expect(last.x+last.w*last.step).toBeGreaterThanOrEqual(right)
  expect(last.y+last.h*last.step).toBeGreaterThanOrEqual(bottom)
  expect(displayTiles(image,1,0,0,3840,2160)[0].step).toBe(1)
})

test('タイル境界をまたぐ移動で表示解像度が往復しない',()=>{
  const image={source:{id:1,index:0},naturalWidth:24000,naturalHeight:12000}
  const steps=[0,1,511,512].map(x=>displayTiles(image,.75,x,0,x+4096,4096)[0].step)
  expect(new Set(steps).size).toBe(1)
})

import {handleAt, resizeArea} from '../packages/ui/crop-frame'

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

test('ダブルタップで絵巻は同じ場所に高さ合わせ、単体は中央へ戻る',()=>{
  const p={x:300,y:150}
  const scroll=new Viewport(800,400,30)
  scroll.move(2000)
  const anchor=(p.x-scroll.x)/scroll.w
  scroll.doubleTap(p)
  expect(scroll.zoom).toBe(2)
  expect((p.x-scroll.x)/scroll.w).toBeCloseTo(anchor)
  scroll.doubleTap(p)
  expect(scroll.h).toBe(400)
  expect(scroll.y).toBe(0)
  expect(scroll.offset).toBeCloseTo(2000)
  const single=new Viewport(800,400,1.5)
  single.doubleTap(p)
  expect(single.zoom).toBe(2)
  single.doubleTap(p)
  expect([single.zoom,single.top,single.offset]).toEqual([1,0,0])
})
