import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--password-store=basic']})
try {
  const page=await browser.newPage()
  page.setDefaultTimeout(4000)
  const story=async id=>page.goto(server.resolvedUrls.local[0]+'tests/components/#'+id)
  const vertical=async selector=>{
    const box=await page.locator(selector).boundingBox()
    assert(box.height>box.width*1.3,selector)
    return box
  }
  await story('ratio')
  for(const [width,height] of [[360,720],[685,343],[1280,720]]){
    await page.setViewportSize({width,height})
    const trigger=page.locator('.ratio')
    await trigger.click()
    const picker=page.getByRole('dialog')
    assert.equal(await picker.getByRole('button').count(),10)
    await vertical('.ratio-picker button[value="16:9"] span')
    for(const value of ['16:9','9:16','1:1']){
      const {width:w,height:h}=await picker.locator('button[value="'+value+'"] i').boundingBox()
      const [x,y]=value.split(':').map(Number)
      assert(Math.abs(w/h-x/y)<.01)
    }
    assert(await picker.evaluate(d=>d.scrollHeight<=d.clientHeight+1 && d.scrollWidth<=d.clientWidth+1))
    await picker.locator('button[value="16:9"]').click()
    assert.equal(await trigger.getAttribute('value'),'16:9')
    await trigger.click()
    await page.keyboard.press('Escape')
    await picker.waitFor({state:'hidden'})
    assert.equal(await trigger.getAttribute('value'),'16:9')
    await trigger.click()
    await picker.getByText('自由').click()
    assert.equal(await trigger.getAttribute('value'),'')
    await page.locator('#night').click()
  }
  await story('format')
  for(const [width,height] of [[360,640],[844,390],[640,320],[1280,720]]){
    await page.setViewportSize({width,height})
    await page.locator('.format').click()
    const picker=page.getByRole('dialog')
    await picker.waitFor()
    await page.evaluate(()=>document.fonts.ready)
    const options=picker.locator('button[value]')
    assert.equal(await options.count(),9)
    assert(await options.evaluateAll(items=>items.every(b=>b.scrollWidth<=b.clientWidth+1 &&
      b.scrollHeight<=b.clientHeight+1 && getComputedStyle(b.firstElementChild).writingMode==='vertical-rl')))
    await options.last().click()
    await page.locator('.format').click()
    assert.equal(await picker.locator('[aria-pressed=true]').getAttribute('value'),'jxl')
    await page.keyboard.press('Escape')
    await picker.waitFor({state:'hidden'})
    await page.locator('#night').click()
  }
  await story('angle')
  const a=await vertical('.angle')
  for(const frac of [.2,.8]){
    await page.mouse.click(a.x+a.width/2,a.y+a.height*frac)
    assert(Number(await page.locator('.angle').inputValue())*(.5-frac)>0)
  }
  for(const [id,value] of [['degrees','-2.25'],['address','https://example.org/']]){
    await story(id)
    await vertical('.'+id)
    const input=page.locator('.'+id)
    await input.fill(value)
    assert.equal(await input.inputValue(),value)
  }
  await story('action')
  await page.getByRole('button',{name:'切り抜く'}).click()
  console.log('PASS: 保存形式、縦横比、角度、数値欄、URL 欄、ボタン')
} finally {
  await browser.close()
  await server.close()
}
