import assert from 'node:assert/strict'

export async function testFullscreen({page,session,click,shown,find,size}) {
  await click('.fullscreen')
  await shown('.touch-fullscreen.immersive')
  for (const [width,height,right,bottom] of [[844,390,0,0],[844,390,64,38],[375,812,0,40]]) {
    await size(width,height)
    await page.evaluate(([right,bottom])=>{
      document.documentElement.style.setProperty('--native-right',right+'px')
      document.documentElement.style.setProperty('--native-bottom',bottom+'px')
    },[right,bottom])
    await page.waitForFunction(()=>{
      const root=document.querySelector(".reading")
      return root.querySelector("canvas").clientHeight+root.querySelector(".navigation").offsetHeight===root.clientHeight
    })
    for(const selector of ['nav','.toggle','output'])assert(!await find(selector).isVisible())
    await shown('.scrollbar')
    const map=await find('.minimap canvas').boundingBox()
    assert(Math.abs(map.width/map.height-20)<.1,JSON.stringify(map))
    assert(map.x+map.width<=width-Math.max(right,24)+1)
    assert(map.y+map.height<=height-Math.max(bottom,24)+1)
    await page.mouse.click(map.x+map.width*.5,map.y+map.height*.5)
    assert(Math.abs(parseFloat(await find('output').textContent())-50)<1)
  }
  const menu='.fullscreen-menu[open]'
  const touch = (type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  await touch('touchStart',[{x:110,y:180}])
  await touch('touchMove',[{x:160,y:180}])
  await page.waitForTimeout(650)
  await touch('touchEnd')
  assert(!await find(menu).isVisible())
  await touch('touchStart',[{x:90,y:180},{x:190,y:180}])
  await page.waitForTimeout(650)
  await touch('touchEnd')
  assert(!await find(menu).isVisible())
  await touch('touchStart',[{x:100,y:180}])
  await shown(menu)
  await touch('touchEnd')
  await click(menu+' [data-action=reset]')
  assert.equal(await find('output').textContent(),'0.0%')
  await page.mouse.click(100,180,{button:'right'})
  await shown(menu)
  await click(menu+' [data-action=fullscreen]')
  await shown('.himotoku:not(.touch-fullscreen) nav')
  await shown('output')
  console.log('OK  全画面の右クリック・長押し・移動とピンチの除外・ミニマップの縦横比とクリック位置')

  // Simulate changing Android system insets and window dimensions together.
  for (const [w,h,x,y] of [[844,390,31,12],[375,812,0,35],[680,320,14,16],[375,812,0,0]]) {
    await size(w,h)
    await page.evaluate(([x,y])=>{
      const html=document.documentElement
      html.classList.add('android')
      html.style.setProperty('--frame-left',x+'px')
      html.style.setProperty('--frame-bottom',y+'px')
    },[x,y])
    await page.waitForFunction(([w,h,x,y])=>{
      const root=document.querySelector('.reading')
      const rect=root.getBoundingClientRect()
      const canvas=root.querySelector('canvas')
      return rect.x===x && rect.y===0 && rect.right===w && rect.bottom===h-y &&
        canvas.clientWidth+root.querySelector('nav').offsetWidth===rect.width &&
        canvas.clientHeight+root.querySelector('.navigation').offsetHeight===rect.height
    },[w,h,x,y])
  }
  await page.evaluate(()=>document.documentElement.classList.remove('android'))
  console.log('OK  Android のウィンドウとシステムバーのサイズ変更後の表示範囲')
}
