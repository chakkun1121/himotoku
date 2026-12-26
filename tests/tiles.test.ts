import { expect, test } from 'bun:test'
import { displayTiles, visibleTiles } from '../packages/core/raster'

test('巨大画像の右端では見えているタイルだけを列挙する', () => {
  const tiles = visibleTiles({naturalWidth: 222675, naturalHeight: 5209}, .125, 214675, 0, 222675, 5209)
  expect(tiles.length).toBeLessThanOrEqual(6)
  expect(tiles.every(t => t.step === 8 && t.w <= 512 && t.h <= 512 && t.x > 210000)).toBe(true)
  expect(tiles.some(t => t.x + t.w * t.step >= 222675)).toBe(true)
})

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
