import {expect,test} from 'bun:test'
import {services,parseInfo} from '../packages/core/iiif'
import {computeSliceGrid,getSliceCell} from '../packages/core/printing'
import {png} from '../packages/core/png'
import {unzlibSync} from 'fflate'

test('IIIF 2 目録とクエリ形式サービス、IIIF 3 の右端タイル',()=>{
  const service={'@id':'https://example.org/iiif/?IIIF=/a.tif'}
  const v2={sequences:[{canvases:[{images:[{resource:{service}}]}]}]}
  const [url]=services(v2,'https://example.org/manifest.json')
  expect(url).toBe('https://example.org/iiif/?IIIF=/a.tif/info.json')
  const info=parseInfo({type:'ImageService3',width:9613,height:5323,tiles:[{width:256}]},url)
  expect(info.request({x:9216,y:0,w:100,h:256,step:4})).toBe(service['@id']+'/9216,0,397,1024/100,256/0/default.jpg')
})
test('IIIF 3 目録と IIIF 2 画像の幅指定',()=>{
  const v3={items:[{items:[{items:[{body:{service:[{id:'/image/1'}]}}]}]}]}
  const [url]=services(v3,'https://example.org/man')
  const info=parseInfo({width:640,height:1024},url)
  expect(info.request({x:0,y:0,w:320,h:512,step:2})).toBe('https://example.org/image/1/0,0,640,1024/320,/0/default.jpg')
  expect(()=>services({},'file:///')).toThrow()
})
test('印刷は右端から、のりしろと上下段を保持する',()=>{
  const source={width:400,height:100}
  const grid=computeSliceGrid({source,currentPdfW:210,currentRowHeightMm:100,currentScale:1,overlapMm:10,effectiveRows:2})
  expect(grid.totalPages).toBe(1)
  expect(getSliceCell(grid,source,0)?.sX).toBe(200)
  expect(getSliceCell(grid,source,1)?.sW).toBe(210)
  expect(getSliceCell(grid,source,2)).toBeNull()
})
test('PNGの走査行を復元できる',async()=>{
  const row=Uint8Array.of(0,23,45,67,255)
  const chunks:Uint8Array[]=[]
  for await(const chunk of png(1,1,(async function*(){yield row})())) chunks.push(chunk)
  expect(unzlibSync(chunks[2].slice(8,-4))).toEqual(row)
})
