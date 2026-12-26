import assert from 'node:assert/strict'

export async function testGallery({page,click,shown,find}, art) {
  await click('nav .open')
  const batch=page.waitForEvent('filechooser')
  await click('.local-file')
  // Force the WebKit fallback on the first thumbnail only.
  await page.evaluate(()=>{
    const encode=HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL=function(type,...args){
      if(type==='image/webp'){
        HTMLCanvasElement.prototype.toDataURL=encode
        return encode.call(this,'image/png')
      }
      return encode.call(this,type,...args)
    }
  })
  const galleryFiles=Array.from({length:26},(_,i)=>({name:'gallery-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(art,'base64')}))
  await (await batch).setFiles(galleryFiles)
  for (const [i,file] of galleryFiles.entries()) {
    if(i)await page.keyboard.press('ArrowLeft')
    await page.waitForFunction(name=>{
      const card=document.querySelector('.recent-preview .recent-item')
      return card?.title===name && card.querySelector('img')?.src.startsWith('data:image/webp;')
    },file.name)
  }
  await page.reload()
  await shown('.cover .recent-item:first-child img')
  assert.equal(await find('.recent-preview .recent-item').count(),3)
  await click('.cover .open')
  await click('.history')
  await shown('.older-history')
  assert.equal(await find('.recent-list .recent-item').count(),24)
  await click('.older-history')
  await shown('.newer-history')
  await page.waitForFunction(()=>document.querySelector('.recent-list [title="gallery-0.png"] img')?.naturalWidth>0)
  const thumb=await find('.recent-list [title="gallery-0.png"] img').evaluate(img=>[img.src.slice(0,15),img.naturalWidth,img.naturalHeight,devicePixelRatio])
  assert.equal(thumb[0],'data:image/webp')
  assert(thumb[1]<=Math.ceil(122*thumb[3]) && thumb[2]<=Math.ceil(99*thumb[3]))
  assert(Math.abs(thumb[1]/thumb[2]-4/3)<.03)
  await click('.newer-history')
  await shown('.older-history')
  page.once('dialog',d=>d.accept())
  await click('.clear-history')
  await shown('.empty-history')
  await click('.back-open')
  await click('.close-open')
  console.log('OK  履歴26件・ページ移動・WebP代替エンコード・縦横比・全件削除')
}
