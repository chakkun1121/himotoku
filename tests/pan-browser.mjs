import assert from 'node:assert/strict'

export async function testFastPan(page,url){
  for(const remote of [false,true]){
    await page.goto(url)
    await page.evaluate(async remote=>{
      const {mount}=await import('/packages/ui/index.ts')
      const {join}=await import('/packages/core/edit.ts')
      localStorage.setItem('himotoku:minimap','0')
      localStorage.setItem('himotoku:scrollbar','0')
      const low=new Promise(resolve=>window.releaseLow=resolve)
      const high=new Promise(resolve=>window.releaseHigh=resolve)
      window.overviews=0
      const pages=Array.from({length:16},(_,i)=>({
        naturalWidth:1024,naturalHeight:1024,remote,
        async tile(r){
          const small=r.step>=8
          if(small){window.overviews++;await low}
          else if(i>7)await high
          const tile=document.createElement('canvas')
          tile.width=r.w;tile.height=r.h
          const c=tile.getContext('2d')
          c.fillStyle=small?'#116633':'#dd3322'
          c.fillRect(0,0,r.w,r.h)
          return tile
        }
      }))
      const image=join(pages)
      image.remote=remote
      window.center=()=>{
        const c=document.querySelector('main > canvas')
        return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[0]
      }
      mount(document.querySelector('main'),{launchImage:async()=>({image,name:'pages'})})
    },remote)
    await page.waitForFunction(()=>center()===221 && overviews>0 && document.querySelector('.held-frame').width)
    assert(!await page.locator('.navigation').isVisible())
    await page.keyboard.press('End')
    await page.waitForSelector('.held-frame:visible')
    await page.evaluate(()=>releaseLow())
    await page.waitForFunction(()=>center()===17 && document.querySelector('.held-frame').hidden)
    await page.evaluate(()=>window.dispatchEvent(new Event('himotoku-trim')))
    for(let i=0;i<3;i++){
      await page.keyboard.press('Home')
      await page.keyboard.press('End')
      assert(await page.evaluate(()=>{
        const c=document.querySelector('main > canvas')
        const pixels=c.getContext('2d').getImageData(0,c.height/2,c.width,1).data
        return pixels.every((n,i)=>i%4!==3 || n===255)
      }), 'unresolved destinations have a continuous preview')
    }
    assert.equal(await page.evaluate(()=>overviews),16)
    await page.evaluate(()=>releaseHigh())
    await page.waitForFunction(()=>center()===221)
    console.log('OK  ミニマップ非表示、全景待ち、原寸応答を止めた高速往復、原寸への復帰',remote?'IIIF':'連結')
  }
}
