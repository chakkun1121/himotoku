import { expect, test } from 'bun:test'
import { tickPitch } from '../packages/core/ruler'

test('上下の目盛りから原寸の間隔を推定する',()=>{
  for(const pitch of [3.98,8,15.9]){
    const pixels=new Uint8ClampedArray(512*32*4)
    for(let y=0;y<32;y++)for(let x=0;x<512;x++) {
      pixels[(y*512+x)*4]=(y<8 && x%pitch<2)?30:210
    }
    expect(Math.abs(tickPitch(pixels,512,32)!-pitch)).toBeLessThan(.05)
  }
})

test('無地や単発の模様には縮尺を付けない',()=>{
  const pixels=new Uint8ClampedArray(512*32*4)
  expect(tickPitch(pixels,512,32)).toBeUndefined()
  for(let x=0;x<512;x++)pixels[4*x]=x%4===0?255:0
  expect(tickPitch(pixels,512,32)).toBeUndefined()
})
