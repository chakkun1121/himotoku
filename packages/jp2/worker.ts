import url from './codec.wasm?url'
type Codec={
  memory: WebAssembly.Memory
  _initialize(): void
  allocate(length:number):number
  convert(w:number,h:number,quality:number,budget:number,raw:boolean):number
  output():number
  length():number
  dimensions():number
}

self.onmessage=async({data:{input,width,height,quality,budget,raw}})=>{
  try{
    // This reactor needs no file descriptors, environment, or clock.
    const unavailable=()=>8
    const api={
      environ_get:()=>0,
      environ_sizes_get:(count:number,size:number)=>{
        const view=new DataView(m.memory.buffer)
        view.setUint32(count,0,true)
        view.setUint32(size,0,true)
        return 0
      },
      clock_time_get:unavailable,fd_close:unavailable,fd_fdstat_get:unavailable,
      fd_prestat_get:unavailable,fd_prestat_dir_name:unavailable,fd_seek:unavailable,
      fd_write:unavailable,proc_exit:()=>{throw Error('JPEG 2000 の処理を終了しました')}
    }
    const binary=await (await fetch(url)).arrayBuffer()
    const {instance}=await WebAssembly.instantiate(binary,{wasi_snapshot_preview1:api})
    const m=instance.exports as unknown as Codec
    m._initialize()
    const src=input instanceof File?new Uint8Array(await input.arrayBuffer()):input
    const address=m.allocate(src.length)
    new Uint8Array(m.memory.buffer,address,src.length).set(src)
    const ok=m.convert(width,height,quality,budget-src.length,raw)
    const bytes=new Uint8Array(m.memory.buffer,m.output(),m.length()).slice()
    if(!ok)throw Error(new TextDecoder().decode(bytes))
    const [w,h]=new Uint32Array(m.memory.buffer,m.dimensions(),2)
    self.postMessage({bytes,width:w,height:h},{transfer:[bytes.buffer]})
  }catch(error){self.postMessage({error:String(error)})}
}
