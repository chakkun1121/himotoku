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

import { mockIPC } from '@tauri-apps/api/mocks'
import { nativeRaster } from '../src/adapters/native-raster'

test('JXL の全体展開が終わる前に履歴の縮小タイルを要求する',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window')
  Object.defineProperty(globalThis,'window',{configurable:true,value:{crypto}})
  try {
    const pending=Promise.withResolvers<[number,number]>()
    const preview=Promise.withResolvers<string>()
    mockIPC(cmd=>cmd==='image_digest'?'fingerprint':pending.promise)
    const loading=nativeRaster({id:1,index:0},{cached:preview.resolve},'巻.JXL')
    expect(await preview.promise).toBe('fingerprint')
    pending.resolve([3200,1600])
    const result=await loading
    await result.digestReady
    expect(result.digest).toBe('fingerprint')
  } finally {
    if(original)Object.defineProperty(globalThis,'window',original)
    else Reflect.deleteProperty(globalThis,'window')
  }
})
