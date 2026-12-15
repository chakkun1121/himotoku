import { test,expect } from 'bun:test'
import {pngHeader,scanlines} from '../packages/core/scanlines'
import {png} from '../packages/core/png'

test('Web 版は PNG の各行を順に復元する',async()=>{
  const parts: BlobPart[]=[]
  async function* source(){
    for(let i=0;i<100;i++){
      const row=new Uint8Array(22000*4+1)
      row[3]=i
      yield row
    }
  }
  for await(const part of png(22000,100,source())) parts.push(part)
  const blob = new Blob(parts)
  const info=await pngHeader(blob)
  expect(info?.width).toBe(22000)
  let i=0
  for await(const pixels of scanlines(blob,info!)){
    expect(pixels[2]).toBe(i++)
  }
  expect(i).toBe(100)
})

import { BrowserFallbackAdapter } from '../src/adapters/browser'

test('Web 版は複数選択した画像を自然順に必要な分だけ開く', async () => {
  const reads: string[] = []
  class TestBrowser extends BrowserFallbackAdapter {
    protected override async decode(file: File) {
      reads.push(file.name)
      return { naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement
    }
  }
  const selected = ['10.jpg', '1.jpg', '2.jpg'].map(name => new File([], name))
  const first = await new TestBrowser().open(selected)
  expect(first?.name).toBe('1.jpg')
  expect(reads).toEqual(['1.jpg'])
  expect((await first?.gallery?.at(1))?.name).toBe('2.jpg')
  expect(reads).toEqual(['1.jpg', '2.jpg'])
})
