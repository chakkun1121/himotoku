import { expect, test } from 'bun:test'
import { imageWindow, linuxNeedsMaximize } from '../src/adapters/window-size'

const area = {position:{x:0,y:32},size:{width:1280,height:768}}

test('単体画像の原寸を使い、画面に収まる位置を維持する',()=>{
  expect(imageWindow({width:640,height:480},area,1,{x:100,y:80}))
    .toEqual({width:640,height:480,x:100,y:80})
})

test('横長の絵巻と巨大画像では作業領域を軸ごとに上限にする',()=>{
  expect(imageWindow({width:160000,height:350},area,1,{x:120,y:480}))
    .toEqual({width:1280,height:350,x:0,y:450})
  expect(imageWindow({width:8000,height:6000},area,1,{x:120,y:0}))
    .toEqual({width:1280,height:768,x:0,y:32})
})

test('左の高 DPI モニターで小さな画像を開いても操作領域を残す',()=>{
  const left = {...area,position:{x:-1280,y:-200}}
  expect(imageWindow({width:16,height:16},left,2,{x:-400,y:100}))
    .toEqual({width:640,height:560,x:-640,y:8})
})

test('Linux は位置調整が必要な拡大と外枠の分だけはみ出す場合に最大化する',()=>{
  const inner={width:640,height:480},outer={width:648,height:488}
  const origin={x:600,y:80}
  expect(linuxNeedsMaximize(area,origin,outer,{inner,target:{width:675,height:480}})).toBe(true)
  expect(linuxNeedsMaximize(area,origin,outer,{inner,target:{width:672,height:480}})).toBe(false)
  expect(linuxNeedsMaximize(area,origin,outer,{inner,target:{width:1280,height:768}})).toBe(true)
  expect(linuxNeedsMaximize(area,origin,outer)).toBe(false)
  expect(linuxNeedsMaximize(area,{x:700,y:80},outer)).toBe(true)
})

test('Linux で原点しか取得できない場合、拡大のみ最大化し、正常な連結や縮小では維持する',()=>{
  const inner={width:900,height:500}
  for(const pos of [null,{x:0,y:0}]){
    expect(linuxNeedsMaximize(area,pos,inner,{inner,target:{width:960,height:500}})).toBe(true)
    expect(linuxNeedsMaximize(area,pos,inner,{inner,target:{width:640,height:480}})).toBe(false)
    expect(linuxNeedsMaximize(area,pos,inner)).toBe(false)
  }
  const left={...area,position:{x:-1280,y:-200}}
  expect(linuxNeedsMaximize(left,{x:-920,y:-100},inner)).toBe(false)
  expect(linuxNeedsMaximize(left,{x:-875,y:-100},inner)).toBe(true)
})
