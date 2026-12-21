import type { Raster } from '../core/raster'
import type { Edit } from '../core/edit'
import { region } from './render'

// BITMAPV4HEADER with alpha masks and top-down BGRA scanlines.
export async function* fullBMP(image:Raster,edit:Edit,progress:(s:string)=>void){
  const {w,h}=edit
  const size=122+w*h*4
  if(size>0xffffffff)throw Error('BMP は４ＧＢ未満の範囲を選択してください')
  const header=new Uint8Array(122)
  const view=new DataView(header.buffer)
  const u32=(offset:number,n:number)=>view.setUint32(offset,n,true)
  header.set([66,77])
  u32(2,size)
  u32(10,122)
  u32(14,108)
  u32(18,w)
  u32(22,-h)
  view.setUint16(26,1,true)
  view.setUint16(28,32,true)
  u32(30,3)
  u32(34,size-122)
  u32(54,0xff0000)
  u32(58,0xff00)
  u32(62,0xff)
  u32(66,0xff000000)
  u32(70,0x73524742)
  yield header
  const rows=Math.max(1,Math.min(512,Math.floor(1048576/w)))
  for(let y=0;y<h;y+=rows){
    const height=Math.min(rows,h-y)
    const band=new Uint8Array(height*w*4)
    for(let x=0;x<w;x+=4096){
      const width=Math.min(4096,w-x)
      const canvas=await region(image,edit,{x,y,w:width,h:height},width,height)
      const p=canvas.getContext('2d')!.getImageData(0,0,width,height).data
      canvas.width=0
      for(let i=0;i<p.length;i+=4){
        const r=p[i]
        p[i]=p[i+2]
        p[i+2]=r
      }
      for(let row=0;row<height;row++)
        band.set(p.subarray(row*width*4,(row+1)*width*4),(row*w+x)*4)
    }
    yield band
    progress('保存中　'+Math.floor(100*(y+height)/h)+'％')
  }
}
