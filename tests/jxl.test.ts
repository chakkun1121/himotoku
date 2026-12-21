import { expect, test } from 'bun:test'
import { dimensions } from '../packages/jxl/header'

test('JPEG XL のコンテナ、裸の符号列と分割ボックスを展開前に判定',async()=>{
  const file=await Bun.file('tests/fixtures/green.jxl').bytes()
  const start=Buffer.from(file).indexOf('jxlc')+4
  expect(start).toBeGreaterThan(4)
  const raw=file.slice(start)
  const split=Uint8Array.from([...file.slice(0,12),
    0,0,0,13,106,120,108,112,0,0,0,0,raw[0],
    0,0,0,0,106,120,108,112,128,0,0,1,...raw.slice(1)])
  for(const bytes of [raw,file,split])expect(dimensions(bytes)).toEqual({width:64,height:32})
  for(const bad of [raw.slice(0,2),file.slice(0,18),new Uint8Array(14)])expect(()=>dimensions(bad)).toThrow()
})
