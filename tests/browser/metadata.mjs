import assert from 'node:assert/strict'

export async function testMetadata({page,click,shown,find,size}) {
  await size(900,520)
  await page.reload()
  await shown('.cover .recent-item img')
  assert.equal(await find('.recent-preview .recent-item').count(),1)
  assert(!await find('.seal').count())
  for (const [w,h] of [[375,812],[844,390],[900,520]]){
    await size(w,h)
    await page.waitForFunction(([w,h])=>{
      const card=document.querySelector('.recent-preview .recent-item')
      const r=card.getBoundingClientRect()
      const title=document.querySelector('.title-block').getBoundingClientRect()
      return innerWidth===w && innerHeight===h && r.x>=0 && r.right<=title.left &&
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.recent-item')===card
    },[w,h])
  }
  await click('.recent-preview .recent-item')
  await shown('.reading')
  await click('nav .open')
  await click('.open-panel .history')
  await click('.recent-list .forget')
  await shown('.empty-history')
  await click('.back-open')
  const selectLocal=page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  const art=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=800;c.height=600
    c.getContext('2d').fillRect(0,0,c.width,c.height)
    return c.toDataURL().split(',')[1]
  })
  await (await selectLocal).setFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(art,'base64')})
  await page.waitForFunction(()=>document.title.includes('test.png'))
  await click('.imageInfo')
  await shown('.image-details[open]')
  assert.equal(await find('.image-details dd').first().evaluate(e=>getComputedStyle(e).writingMode),'horizontal-tb')
  const details = await find('.image-details').textContent()
  assert.match(details,/800 × 600 px/)
  assert.match(details,/test.png/)
  assert.match(details,/バイト/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('i')
  await click('.image-details button')
  assert.equal(await find('.image-details[open]').count(),0)
  console.log('OK  横書きの画像情報とキーボード操作')
  return art
}
