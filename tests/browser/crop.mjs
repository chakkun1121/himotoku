import assert from 'node:assert/strict'

export async function testCrop({page,click,find,size}) {
  await click('.editing')
  for(const [width,height] of [[375,812],[844,390],[900,520]]){
    await size(width,height)
    await page.waitForFunction(([w,h])=>{
      const panel=document.querySelector('.adjustments-panel').getBoundingClientRect()
      const canvas=document.querySelector('main > canvas').getBoundingClientRect()
      return innerWidth===w&&innerHeight===h&&canvas.width>0&&Math.abs(canvas.right-panel.left)<1
    },[width,height])
  }
  await click('.measure')
  const drawing=await find('main > canvas').first().boundingBox()
  const mark=async()=>{
    for(const x of [.4,.6]) await page.mouse.click(drawing.x+drawing.width*x,drawing.y+drawing.height*.5)
  }
  await mark()
  await click('.useScale')
  await mark()
  assert.match(await find('.lengthResult').textContent(),/1\.00㎝/)
  await click('.cut')
  await click('.crop')
  assert(!await find('.measureTools').isVisible())
  const canvasBox=await find('main > canvas').first().boundingBox()
  const frameRect=async()=>page.evaluate(()=>window.cropFrame)
  await page.evaluate(()=>{
    const ctx=document.querySelector('main > canvas').getContext('2d')
    const stroke=ctx.strokeRect
    ctx.strokeRect=function(x,y,w,h){
      if(this.strokeStyle==='#ac352a' && w>10) window.cropFrame={x,y,w,h}
      stroke.call(this,x,y,w,h)
    }
  })
  const dragFrame=async(x,y,dx,dy)=>{
    await page.mouse.move(canvasBox.x+x,canvasBox.y+y)
    await page.mouse.down()
    await page.mouse.move(canvasBox.x+x+dx,canvasBox.y+y+dy,{steps:3})
    await page.mouse.up()
  }
  await dragFrame(canvasBox.width*.35,canvasBox.height*.35,110,90)
  const initialFrame=await frameRect()
  await dragFrame(initialFrame.x+initialFrame.w,initialFrame.y+initialFrame.h/2,24,0)
  const resizedFrame=await frameRect()
  assert(resizedFrame.w>initialFrame.w+18 && resizedFrame.h===initialFrame.h)
  await page.keyboard.press('Escape')
  assert(await find('.cut').isDisabled())
  await click('.ratio')
  await page.keyboard.press('Escape')
  assert(await find('.ratio').isVisible())
  await click('.ratio')
  await click('.ratio-picker button[value="4:5"]')
  const box=await find('main > canvas').first().boundingBox()
  await page.mouse.move(box.x+box.width*.25,box.y+box.height*.2)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width*.70,box.y+box.height*.8,{steps:5})
  await page.mouse.up()
}
