import assert from 'node:assert/strict'

export async function testThumbnails(page) {
  const thumbnails=await page.evaluate(async()=>{
    const {recent}=await import('/packages/ui/recent.ts')
    const root=document.querySelector('main').cloneNode(true)
    const controller=new AbortController()
    const history=recent(root,{remember:async source=>String(source.index)},()=>{},()=>{},controller.signal,()=>undefined)
    for(const [index,color] of ['red','blue'].entries()){
      history.discardPending()
      history.remember({name:index+'.jpg',image:{source:{id:1,index},naturalWidth:4096,naturalHeight:2048,
        async tile({w,h}){
          await new Promise(resolve=>setTimeout(resolve,index?5:150))
          const canvas=document.createElement('canvas')
          canvas.width=w;canvas.height=h
          const ctx=canvas.getContext('2d')
          ctx.fillStyle=color
          ctx.fillRect(0,0,w,h)
          return canvas
        }
      }})
    }
    const colors=[]
    for(const title of ['0.jpg','1.jpg']){
      const img=()=>root.querySelector('.recent-preview [title="'+title+'"] img')
      for(let i=0;i<100&&!img();i++)await new Promise(resolve=>setTimeout(resolve,25))
      const image=img()
      await image.decode()
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.drawImage(image,0,0,10,10)
      const pixels=ctx.getImageData(0,0,10,10).data
      colors.push([pixels[0]>pixels[2],pixels.every((v,i)=>i%4!==3||v===255)])
    }
    controller.abort()
    return colors
  })
  assert.deepEqual(thumbnails,[[true,true],[false,true]])
  console.log('OK  連続で開き、読み込みが逆順に終わっても履歴の画像と全画素が残る')
}
