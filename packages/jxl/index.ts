const budget=(/Android|iPhone|iPad/.test(navigator.userAgent)?224:448)*1024*1024
type Result={bytes:Uint8Array<ArrayBuffer>,width:number,height:number}
async function convert(input:File|ImageData,quality=0){
  const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
  try{
    return await new Promise<Result>((resolve,reject)=>{
      worker.onerror=()=>reject(Error('JPEG XL の処理に失敗しました'))
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.postMessage({input,quality,budget},input instanceof File?[]:[input.data.buffer])
    })
  }finally{worker.terminate()}
}
export async function openJXL(file:File){
  if(file.size>budget/3)throw Error('JPEG XL の読み込みに必要なメモリが足りません')
  const {bytes,width,height}=await convert(file)
  const bitmap=await createImageBitmap(new ImageData(new Uint8ClampedArray(bytes.buffer),width,height))
  return Object.assign(bitmap,{naturalWidth:width,naturalHeight:height,dispose:()=>bitmap.close()})
}
export function checkJXL(width:number,height:number){
  if(width*height>budget/64)throw Error('JPEG XL の保存範囲を小さくしてください')
}
export async function encodeJXL(canvas:HTMLCanvasElement,quality:number){
  const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height)
  canvas.width=0
  return (await convert(pixels,quality)).bytes
}
