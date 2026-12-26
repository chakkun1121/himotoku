import assert from 'node:assert/strict'

export async function testExport({page,click,find,shown,selectFormat,verticalSlider}) {
  await page.evaluate(()=>{
    HTMLAnchorElement.prototype.click=async function(){
      const data=await (await fetch(this.href)).blob()
      const image=await createImageBitmap(data)
      window.exported=[image.width,image.height]
      image.close()
    }
  })
  assert(!await find('.scene').isVisible())
  await page.keyboard.press('Control+s')
  await shown('.saving-panel')
  assert(!await find('.quality').isVisible())
  await click('.format')
  await shown('.format-picker[open]')
  assert.equal(await find('.format-picker button[value]').count(),9)
  assert.equal(await find('.format-picker [aria-pressed=true]').getAttribute('value'),'png')
  assert((await find('.format-picker [value=jp2]').textContent()).includes('可逆・非可逆'))
  await page.keyboard.press('Escape')
  assert.equal(await find('.format').textContent(),'PNG')
  await selectFormat('webp')
  assert.equal(await find('.quality-value').textContent(),'92%')
  await verticalSlider('.quality')
  assert.equal(await find('.quality-value').textContent(),(await find('.quality').inputValue())+'%')
  await selectFormat('jpg')
  assert(await find('.quality').isVisible())
  for(const ext of ['JP2','J2K','JXL','BMP','PNG']){
    await selectFormat(ext)
    assert.equal(await find('.format').textContent(),ext)
    assert(!await find('.quality').isVisible())
  }
  await click('.backEdit')
  assert(await find('.cut').isEnabled())
  assert(!await find('.saveEdit').isVisible())
  await click('.exportSelection')
  assert(!await find('.all').isVisible())
  await click('.scene')
  await page.waitForFunction(()=>!!window.exported)
  const [width,height]=await page.evaluate(()=>window.exported)
  assert(width>0 && width*5===height*4 && height<600)
  await shown('nav .cut')
  await page.keyboard.press('Enter')
  assert(!await find('.cropTools').isVisible())
  assert(await find('.undo').isVisible())
  await click('.cancelEdit')
  console.log('OK  起動履歴の復元・削除、編集領域と選択範囲の原寸書き出し',width,height)
}
