import type { BackendAdapter, OpenedImage } from '../../packages/core'

export class BrowserFallbackAdapter implements BackendAdapter {
  async download(ext: string, data: AsyncIterable<Uint8Array>) {
    const parts: BlobPart[]=[]
    for await (const part of data) parts.push(new Uint8Array(part))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(parts,{type: ext==='pdf' ? 'application/pdf' : 'image/'+ext}))
    a.download = 'himotoku.'+ext
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    return true
  }

  async open(file?: File): Promise<OpenedImage | undefined> {
    if (!file) {
      file = await new Promise<File | undefined>(resolve => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'image/jpeg,image/png,image/webp,image/gif'
        input.onchange = () => resolve(input.files?.[0])
        input.oncancel = () => resolve(undefined)
        input.click()
      })
    }
    if (!file) return
    return { image: await this.decode(file), name: file.name }
  }

  protected async decode(file: Blob) {
    const image = new Image()
    image.src = URL.createObjectURL(file)
    try {
      await image.decode()
      return image
    } finally {
      URL.revokeObjectURL(image.src)
    }
  }
}
