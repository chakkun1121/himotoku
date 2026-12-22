import {fromBlob, type GeoTIFFImage} from 'geotiff'
import type {Region} from '../../packages/core/raster'

import {transform} from '../../packages/archive'
let correct:Awaited<ReturnType<typeof transform>>|undefined
let image:GeoTIFFImage
async function open(file:File) {
  image=await (await fromBlob(file)).getImage()
  const naturalWidth=image.getWidth(),naturalHeight=image.getHeight()
  // A scanner can store a whole uncompressed scan in one strip. Subdivide
  // its in-memory directory at scanline boundaries, leaving the File untouched.
  const dir=image.fileDirectory
  const profile=dir['ICC Profile']
  if(profile && dir.PhotometricInterpretation===2)correct=await transform(new Uint8Array(profile))
  const stride=naturalWidth*image.getBytesPerPixel()
  const size=stride*naturalHeight
  const start=dir.StripOffsets?.[0]
  if(!image.isTiled && dir.StripOffsets.length===1 && (dir.Compression??1)===1 &&
     (dir.PlanarConfiguration??1)===1 && dir.BitsPerSample.every((bits:number)=>bits===8||bits===16) &&
     size>1024*1024 && dir.StripByteCounts[0]===size && start+size<=file.size){
    const rows=Math.max(1,Math.floor(1024*1024/stride))
    const count=Math.ceil(naturalHeight/rows)
    if(count>1000000)throw Error('TIFF の区画が多すぎます')
    dir.RowsPerStrip=rows
    dir.StripOffsets=Array.from({length:count},(_,i)=>start+i*rows*stride)
    dir.StripByteCounts=dir.StripOffsets.map((offset:number)=>Math.min(rows*stride,start+size-offset))
  }
  const w=image.getTileWidth(), h=image.getTileHeight()
  const bytes=w*h*image.getBytesPerPixel()
  if(![w,h,naturalWidth,naturalHeight].every(v=>Number.isSafeInteger(v)&&v>0&&v<=0x7fffffff)
      || bytes>32*1024*1024 || image.getSamplesPerPixel()>8)
    throw Error('この TIFF の区画は Web 版で展開できません。デスクトップ版をお試しください')
  // Reject unsupported codecs before replacing the current image.
  await render({x:0,y:0,w:1,h:1,step:1})
  return {naturalWidth,naturalHeight}
}

// readRGB resizes after decoding. Bound the source window even at overview zoom.
async function render({x,y,w,h,step}:Region) {
  const output=new ImageData(w,h)
  const tw=image.getTileWidth(),th=image.getTileHeight()
  const {PhotometricInterpretation:color,BitsPerSample,ExtraSamples}=image.fileDirectory
  const gray=color===0 || color===1
  const alpha=ExtraSamples?.[0]
  for(let j=0;j<h;){
    const top=y+j*step
    const rows=Math.min(h-j,Math.ceil((th-top%th)/step))
    for(let i=0;i<w;){
      const left=x+i*step
      const cols=Math.min(w-i,Math.ceil((tw-left%tw)/step))
      const width=(cols-1)*step+1,height=(rows-1)*step+1
      const window=[left,top,left+width,top+height]
      const rgb=gray ? await image.readRasters({window,samples:[0],interleave:true}) : await image.readRGB({window,
        enableAlpha:(alpha===1||alpha===2)&&image.getSamplesPerPixel()===4,interleave:true})
      const channels=rgb.length/(width*height)
      const scale=gray ? 255/(2**BitsPerSample[0]-1) : rgb instanceof Uint16Array ? 1/257 : 1
      if(!gray && channels!==3 && channels!==4)throw Error('未対応の TIFF 色形式です')
      for(let v=0;v<rows;v++)for(let u=0;u<cols;u++){
        const src=(v*width+u)*step*channels,dst=((j+v)*w+i+u)*4
        if(gray){
          const value=Number(rgb[src])*scale
          output.data.fill(color===0 ? 255-value : value,dst,dst+3)
          output.data[dst+3]=255
          continue
        }
        const a=channels===4 ? Number(rgb[src+3])*scale : 255
        const factor=alpha===1&&a ? scale*255/a : scale
        for(let c=0;c<3;c++)output.data[dst+c]=Number(rgb[src+c])*factor
        output.data[dst+3]=a
      }
      i+=cols
    }
    j+=rows
  }
  correct?.(output.data)
  return output
}

self.onmessage=async({data}:MessageEvent<File|Region>)=>{
  try {
    if(data instanceof File)self.postMessage(await open(data))
    else {
      const output=await render(data)
      self.postMessage(output,{transfer:[output.data.buffer]})
    }
  } catch(e){self.postMessage({error:'TIFF 読み込みエラー　'+String(e)})}
}
