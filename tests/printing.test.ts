import {expect,test} from 'bun:test'
import {layout, type PrintOptions} from '../packages/ui/print/pages'
import {getSliceCell} from '../packages/core/printing'

const image={w:2400,h:120,x:0,y:0,angle:0}
const sheet:PrintOptions={
  width:297,height:210,rows:1,imageHeight:100,worksheet:true,dots:true,
  overlap:5,brightness:1,contrast:1,saturation:0,opacity:.7
}
test('ワークシートは右端から7枚、上下に55mmずつのメモ欄',()=>{
  const {grid,source,scale,band,error}=layout(image,sheet)
  expect(error).toBe('')
  expect(grid.totalPages).toBe(7)
  const first=getSliceCell(grid,source,0)!
  expect(first.sX+first.sW).toBeCloseTo(image.w)
  expect((band-first.sH*scale)/2).toBeCloseTo(55)
  expect(getSliceCell(grid,source,6)?.sX).toBe(0)
})
test('メモ欄のない用紙、負ののりしろ、過大な分割を保存前に拒否',()=>{
  for(const change of [{height:100},{width:0},{overlap:-1},{overlap:210},{imageHeight:1e8,worksheet:false}]){
    expect(layout(image,{...sheet,...change}).error).toBeTruthy()
  }
  expect(layout(image,{...sheet,worksheet:false,rows:2,imageHeight:220}).grid.totalSlicesY).toBe(3)
})
