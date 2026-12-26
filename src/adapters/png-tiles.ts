import type { PngHeader } from '../../packages/core/scanlines'

export type Job = PngHeader & { file:Blob, budget:number, cache:string }
type Location = [number, number]
type SyncFile = {
  read(bytes: Uint8Array, options:{at:number}): number
  write(bytes: Uint8Array, options:{at:number}): number
  close(): void
}

// Only the worker touches the synchronous OPFS handle. The viewer receives
// one file snapshot and an offset table instead of cloning all tile data.
export class Tiles {
  entries=new Map<string,Blob|Location>()
  private handle?: SyncFile
  private file?: FileSystemFileHandle
  private used=0
  private end=0
  constructor(private job:Job) {}
  private async append(key:string,blob:Blob) {
    const bytes=new Uint8Array(await blob.arrayBuffer())
    if(this.handle!.write(bytes,{at:this.end})!==bytes.length) throw Error('保存容量不足です')
    this.entries.set(key,[this.end,bytes.length])
    this.end+=bytes.length
  }
  async set(key:string,blob:Blob) {
    if(!this.handle && this.used+blob.size>this.job.budget){
      if(!navigator.storage?.getDirectory) throw Error('大きな画像の一時保存に対応していません')
      const dir=await navigator.storage.getDirectory()
      this.file=await dir.getFileHandle(this.job.cache,{create:true})
      this.handle=await (this.file as FileSystemFileHandle & {createSyncAccessHandle():Promise<SyncFile>}).createSyncAccessHandle()
      for(const [id,value] of this.entries) if(value instanceof Blob) await this.append(id,value)
    }
    if(this.handle) await this.append(key,blob)
    else {this.entries.set(key,blob);this.used+=blob.size}
  }
  get(key:string) {
    const value=this.entries.get(key)
    if(!value || value instanceof Blob) return value
    const bytes=new Uint8Array(value[1])
    if(this.handle!.read(bytes,{at:value[0]})!==bytes.length) throw Error('一時ファイルを読み込めません')
    return new Blob([bytes],{type:'image/png'})
  }
  close(){ this.handle?.close(); this.handle=undefined }
  async snapshot(){ this.close();return this.file?.getFile() }
}
