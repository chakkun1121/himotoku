// Simulate the desktop adapter in the Vite page, without opening a native dialog.
export async function mountDesktop(page) {
  await page.evaluate(async()=>{
    const {mount}=await import('/packages/ui/index.ts')
    const {join}=await import('/packages/core/edit.ts')
    const {Gallery}=await import('/packages/core/index.ts')
    localStorage.setItem('himotoku:minimap','1')
    const calls=window.calls={started:0,cancelled:0,tiles:0,fit:0}
    const pages=Array.from({length:18},(_,index)=>({
      naturalWidth:256,naturalHeight:256,source:{id:1,index},
      async tile(r) {
        calls.tiles++
        const c=document.createElement('canvas')
        c.width=r.w
        c.height=r.h
        c.getContext('2d').fillRect(0,0,r.w,r.h)
        return c
      }
    }))
    const gallery=new Gallery(pages.map((_,i)=>String(i)),async i=>pages[i])
    mount(document.querySelector('main'),{
      launchImage:()=>gallery.at(0),
      async fitWindow(){calls.fit++},
      async imageInfo({index}){ return {path:'/画像/'+index+'.jpg',size:1024,modified:null} },
      async metadataHeader(){
        return Uint8Array.of(73,73,42,0,8,0,0,0,1,0,14,1,2,0,7,0,0,0,26,0,0,0,0,0,0,0,147,250,150,123,140,234,0)
      },
      async imageTags(){
        return {
          ...Object.fromEntries(Array.from({length:1200},(_,i)=>['Archive:Tag'+i,'資料番号 '+i])),
          'IFD0:ImageDescription':'????','IPTC:Credit':'<img src=x>','XMP:Rights':{ja:'公開可'},
          'IFD1:ThumbnailImage':'(Binary data 123 bytes, use -b option to extract)'
        }
      },
      saveOnApply:true,
      async save(image,area){
        const first=image.layers[0]
        calls.saved={area,positions:image.layers.map(l=>[l.x-first.x,l.y-first.y])}
        return true
      },
      async trim(){return {x:60,y:12,w:4000,h:200,angle:-2.25}},
      async join(_,options,order) {
        if (options?.pair!==undefined) {
          calls.pair=options.pair
          options.progress(2)
          return join(options.pair.map(i=>pages[i]),[[13,-2]])
        }
        if (options) {
          calls.started++
          options.progress(5)
          if (calls.started===1) {
            await new Promise(resolve=>options.signal.addEventListener('abort',resolve))
            calls.cancelled++
            return
          }
        }
        return join(order.map(i=>pages[i]))
      }
    })
  })
}
