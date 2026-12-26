import assert from 'node:assert/strict'

export async function testPinch({page,session,size,find,pinch}) {
  await page.keyboard.press('Home')
  await session.send('Input.synthesizePinchGesture',
    {x:320,y:300,scaleFactor:1.6,gestureSourceType:'mouse'})
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  assert.notEqual(await find('output').textContent(),'0.0%')
  const shifts=await page.evaluate(async()=>{
    const canvas=document.querySelector('main > canvas')
    const ctx=canvas.getContext('2d')
    const translate=ctx.translate
    const positions=[]
    ctx.translate=function(x,y){
      if(positions.at(-1)===null) positions[positions.length-1]=[x,y]
      translate.call(this,x,y)
    }
    try {
      for(const delta of [{deltaY:20},{deltaX:-20}]){
        positions.push(null)
        canvas.dispatchEvent(new WheelEvent('wheel',{...delta,shiftKey:true,cancelable:true}))
        await new Promise(requestAnimationFrame)
      }
    } finally {ctx.translate=translate}
    return positions
  })
  assert.equal(shifts[0][0],shifts[1][0])
  assert.equal(shifts[1][1]-shifts[0][1],20)
  await page.keyboard.press('Home')
  console.log('OK  デスクトップ Chrome で 1366×768、半幅、矢印キー、ピンチ操作')
  await size(844,390)
  await page.waitForFunction(()=>document.querySelector('.himotoku > canvas').clientWidth===802)
  const rail = await find('nav').boundingBox()
  await pinch(Math.floor(rail.x+rail.width/2))
  assert.equal(await find('output').textContent(),'0.0%')
  await pinch(250)
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  assert.deepEqual(await find('nav').boundingBox(),rail)
  assert.notEqual(await find('output').textContent(),'0.0%')
  await page.keyboard.press('Home')
  const scales = await page.evaluate(railX=>{
    const progress = ()=>document.querySelector('output').textContent
    const native = x=>window.dispatchEvent(new CustomEvent('himotoku-pinch',{detail:[2,x,180]}))
    native(railX)
    const initial=progress()
    native(250)
    const enlarged=progress()
    const canvas=document.querySelector('.himotoku > canvas')
    const gesture=(type,scale)=>canvas.dispatchEvent(Object.assign(
      new Event(type,{bubbles:true,cancelable:true}),{scale,clientX:250,clientY:180}))
    const defaults=[gesture('gesturestart',1),gesture('gesturechange',.75),
      gesture('gesturechange',.5),gesture('gestureend',.5)]
    return {initial,enlarged,final:progress(),defaults}
  },rail.x+rail.width/2)
  assert.equal(scales.initial,'0.0%')
  assert.notEqual(scales.enlarged,scales.initial)
  assert.equal(scales.final,scales.initial)
  assert.deepEqual(scales.defaults,[false,false,false,false])
  console.log('OK  タッチパッドのピンチで画像だけを拡大し、道具バーとページ倍率を維持')
  assert(!await find('.navigation').isVisible())
}
