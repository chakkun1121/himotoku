const budget=(/Android|iPhone|iPad/.test(navigator.userAgent)?224:448)*1024*1024

type Result={bytes:Uint8Array<ArrayBuffer>,width:number,height:number}
async function convert(input:File|Uint8ClampedArray<ArrayBuffer>,width=0,height=0,quality=0,raw=false){
  const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
  try{
    return await new Promise<Result>((resolve,reject)=>{
      worker.onerror=()=>reject(Error('JPEG 2000 の処理に失敗しました'))
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
      worker.postMessage({input,width,height,quality,raw,budget},input instanceof File?[]:[input.buffer])
    })
  }finally{worker.terminate()}
}

export async function openJP2(file:File){
  if(file.size>budget/2)throw Error('JPEG 2000 の読み込みに必要なメモリが足りません')
  const {bytes,width,height}=await convert(file)
  const header=new Uint8Array(await file.slice(0,1<<20).arrayBuffer())
  if(header[4]===106 && header[5]===80){
    const {transform}=await import('../archive')
    const correct=await transform(header)
    correct(bytes)
  }
  const bitmap=await createImageBitmap(new ImageData(new Uint8ClampedArray(bytes.buffer),width,height))
  return Object.assign(bitmap,{naturalWidth:width,naturalHeight:height,dispose:()=>bitmap.close()})
}
export function checkJP2(width:number,height:number){
  if(width*height>budget/56)throw Error('JPEG 2000 の保存範囲を小さくしてください')
}
export async function encodeJP2(canvas:HTMLCanvasElement,quality:number,raw:boolean){
  const {width,height}=canvas
  const pixels=canvas.getContext('2d')!.getImageData(0,0,width,height)
  canvas.width=0
  return (await convert(pixels.data,width,height,quality,raw)).bytes
}
