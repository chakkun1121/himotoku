import decoder from '@jsquash/jxl/codec/dec/jxl_dec.js'
import encoder from '@jsquash/jxl/codec/enc/jxl_enc.js'
import {defaultOptions} from '@jsquash/jxl/meta.js'
import {dimensions} from './header'

// Use the single-threaded modules even in cross-origin isolated WebViews.
self.onmessage=async({data:{input,quality,budget}})=>{
  try{
    if(input instanceof File){
      const buffer=await input.arrayBuffer()
      const {width,height}=dimensions(new Uint8Array(buffer))
      if(width*height*48+input.size*2>budget)throw Error('JPEG XL の展開に必要なメモリが足りません')
      const result=(await decoder()).decode(buffer)
      if(!result)throw Error('JPEG XL を読み取れません')
      const bytes=result.data.slice()
      self.postMessage({bytes,width:result.width,height:result.height},{transfer:[bytes.buffer]})
    }else{
      const result=(await encoder()).encode(input.data,input.width,input.height,{
        ...defaultOptions,effort:4,lossless:!quality,quality:quality?Math.min(99,quality):100
      })
      if(!result)throw Error('JPEG XL の保存に失敗しました')
      const bytes=result.slice()
      self.postMessage({bytes},{transfer:[bytes.buffer]})
    }
  }catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)})}
}
