import {expect,test} from 'bun:test'
import {services,parseInfo,iiifCredit,ndlExample} from '../packages/core/iiif'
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

import {serviceEntries} from '../packages/core/iiif'
import {visibleTiles} from '../packages/core/raster'

test('e国宝型の原寸目録は各ページの追加照会を省き、縮小タイルだけ取得する',()=>{
  const id='https://example.org/iiif/?IIIF=/test.tif'
  const resource={'@id':id+'/full/full/0/default.jpg',width:5000,height:2748,
    service:{'@id':id,profile:['http://iiif.io/api/image/2/level1.json',{}]}}
  const doc={sequences:[{canvases:[{images:[{resource}]}]}]}
  const [entry]=serviceEntries(doc,'https://example.org/manifest.json')
  expect(entry.info).toBeDefined()
  const image=parseInfo(entry.info,entry.url)
  const tiles=visibleTiles(image,1/3,0,0,4300,2748)
  expect(tiles.length).toBe(6)
  expect(image.request(tiles[0])).toBe(id+'/0,0,1536,1536/512,/0/default.jpg')
  expect(visibleTiles(image,1,0,0,512,512)[0].step).toBe(1)
  resource['@id']=id+'/full/300,/0/default.jpg'
  expect(serviceEntries(doc,entry.url)[0].info).toBeUndefined()
})

test('固定タイルしかない巨大画像の全体表示は列挙前に件数を制限する',()=>{
  const image=parseInfo({width:200000,height:70000,tiles:[{width:256,scaleFactors:[1]}]},'https://example.org/info.json')
  expect(visibleTiles(image,.001,0,0,200000,70000,1024)).toBeUndefined()
  expect(visibleTiles(image,1,0,0,256,256,1)?.length).toBe(1)
  expect(()=>parseInfo({width:200000,height:70000,tiles:[{width:200000}]},'https://example.org/info.json')).toThrow()
})

test('IIIF 2 の作品名と出典は日本語を優先し、利用条件も残す',()=>{
  const credit=iiifCredit({label:[{'@language':'en','@value':'Scroll'},{'@language':'ja','@value':'百鬼夜行絵巻'}],
    attribution:'国立国会図書館 National Diet Library, JAPAN',license:['https://example.org/license']},ndlExample)
  expect(credit.title).toBe('百鬼夜行絵巻')
  expect(credit.source).toBe('国立国会図書館 National Diet Library, JAPAN')
  expect(credit.rights).toBe('https://example.org/license')
})

test('IIIF 3 の権利表記と提供元を区別し、記載がなければ配信ドメインを表示',()=>{
  const url='https://example.org/info.json'
  const provider=[{label:{en:['Museum'],ja:['博物館']}}]
  const credit=iiifCredit({provider,requiredStatement:{label:{ja:['出典']},value:{ja:['<b>甲 &amp; 乙</b>']}}},url)
  expect(credit.source).toBe('甲 & 乙')
  expect(credit.provider).toBe('博物館')
  expect(iiifCredit({provider},url).source).toBe('博物館')
  expect(iiifCredit({metadata:[{label:'所蔵',value:'資料館'}]},url).source).toBe('資料館')
  expect(iiifCredit({},url).source).toBe('example.org')
})
