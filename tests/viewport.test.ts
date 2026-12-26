import { expect, test } from 'bun:test'
import { Viewport } from '../packages/core'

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
