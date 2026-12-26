import type { BackendAdapter, OpenedImage } from '../core'
import type { Raster } from '../core/raster'
import { metadataDialog } from './metadata-dialog'
import { metadataFields } from './metadata-fields'

export function imageDetails(root:HTMLElement, backend:BackendAdapter) {
  let revision=0
  const { dialog,search,encoding,source,status,update }=metadataDialog(root,()=>revision++)
  return {
    show(item:OpenedImage,image:Raster) {
      search.value=''
      encoding.value='auto'
      dialog.showModal()
      dialog.scrollTop=0
      const layers=item.url ? undefined : image.layers
      source.hidden=!layers
      source.replaceChildren()
      if(layers) {
        source.add(new Option('連結画像全体',''))
        for(const [i,layer] of layers.entries()) {
          const index=layer.image.source?.index
          const name=index===undefined ? undefined : item.gallery?.names[index]
          source.add(new Option((i+1)+' · '+(name??'画像'),String(i)))
        }
      }
      function load() {
        const request=++revision
        const layer=source.value!=='' ? layers?.[Number(source.value)]?.image : undefined
        const entry=layer?.source ? {name:item.gallery?.names[layer.source.index]??item.name,image:layer} : item
        dialog.scrollTop=0
        const active=()=>request===revision && dialog.open
        void metadataFields(backend,entry,layer??image,active,update).catch(()=>{
          if(request===revision)status.textContent='一部のメタデータを解析できませんでした'
        })
      }
      source.onchange=load
      load()
    },
    close() { dialog.close() }
  }
}
