import assert from 'node:assert/strict'

export function viewerControls(page,session) {
  const size = (width,height)=>session.send('Emulation.setDeviceMetricsOverride',
    {width,height,mobile:true,deviceScaleFactor:2})
  const find = selector=>page.locator(selector)
  const click = selector=>find(selector).click()
  const shown = selector=>find(selector).waitFor({state:'visible'})
  async function checkRail(inset=0) {
    const toggle = await find('.toggle').boundingBox()
    const rail = await find('nav').boundingBox()
    assert.equal(toggle.x,rail.x)
    assert.equal(toggle.width+inset,rail.width)
    assert.equal(await find('.toggle').evaluate(el=>getComputedStyle(el).boxShadow),'none')
    return toggle
  }
  const laptop = width=>session.send('Emulation.setDeviceMetricsOverride',
    {width,height:768,mobile:false,deviceScaleFactor:1})
  const pinch = x=>session.send('Input.synthesizePinchGesture',
    {x, y:180, scaleFactor:1.8, gestureSourceType:'mouse'})
  const verticalSlider = async selector=>{
    const slider=find(selector)
    await slider.scrollIntoViewIfNeeded()
    const rect=await slider.boundingBox()
    assert(rect.height>2*rect.width)
    const at=async fraction=>{
      await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height*fraction)
      return Number(await slider.inputValue())
    }
    assert(await at(.2)>await at(.8))
  }
  const selectFormat=async ext=>{
    await click('.format')
    await click('.format-picker button[value="'+ext.toLowerCase()+'"]')
  }
  return { page,session,size,find,click,shown,checkRail,laptop,pinch,verticalSlider,selectFormat }
}

export async function scrollFixture({ page, click, shown }) {
  const png = await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=2400
    canvas.height=120
    canvas.getContext("2d").fillRect(0,0,2400,120)
    return canvas.toDataURL().split(',')[1]
  })
  const file = {name:'scroll.png', mimeType:'image/png', buffer:Buffer.from(png,'base64')}
  async function open() {
    await click('.cover .open')
    await shown('.open-panel')
    const chooser = page.waitForEvent('filechooser')
    await click('.local-file')
    await (await chooser).setFiles(file)
    await shown('.reading')
  }
  return { file, open }
}
