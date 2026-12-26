import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

export async function testLaptopPrint({page,session,size,click,shown,find,checkRail,laptop}, open) {
  // Chromebook-sized laptop and split windows. This exercises the PWA in
  // desktop Chrome, without claiming to emulate the ChromeOS file manager.
  await laptop(1366)
  await open()
  await page.keyboard.press('ArrowLeft')
  const moved = await find('output').textContent()
  assert.notEqual(moved,'0.0%')
  await page.keyboard.press('End')
  assert.equal(await find('output').textContent(),'100.0%')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await find('output').textContent(),moved)
  await page.keyboard.press('Control+p')
  await shown('.printing-panel')
  await shown('.printing-panel .frame canvas')
  assert.equal(await find('.printing-panel .tabs span').first().evaluate(e=>getComputedStyle(e).writingMode),'vertical-rl')
  await find('.printing-panel select').nth(2).selectOption('2')
  await find('.printing-panel [name=printMode]').last().check()
  const gridDownload=page.waitForEvent('download')
  await click('.printing-panel div:has(> .slider) .calibrate')
  await shown('.printing-panel .calibration')
  assert.match(await find('.printing-panel .calibration').textContent(),/作品と同じ用紙/)
  const reference=readFileSync(await (await gridDownload).path()).toString('latin1')
  assert(reference.startsWith('%PDF')&&reference.includes('/Count 1'))
  await find('.printing-panel .measured').fill('98')
  assert.equal(await find('.printing-panel .correction').inputValue(),'102.0408')
  await click('.printing-panel .apply')
  assert.match(await find('.printing-panel .edit-correction').textContent(),/102.04%/)
  await click('.printing-panel .tabs button:last-child')
  await shown('.printing-panel [name=wsMemo]:checked')
  await click('.printing-panel .edit-correction')
  await find('.printing-panel .correction').fill('100')
  await click('.printing-panel .apply')
  const range=find('.printing-panel input[type=range]').first()
  await range.scrollIntoViewIfNeeded()
  const track=await range.boundingBox()
  assert(track.height>track.width)
  await page.mouse.click(track.x+track.width/2,track.y+track.height*.2)
  assert(Number(await range.inputValue())>1)
  await page.mouse.click(track.x+track.width/2,track.y+track.height*.8)
  assert(Number(await range.inputValue())<1)
  await find('.printing-panel select').first().selectOption('a3')
  await find('.printing-panel select').nth(1).selectOption('portrait')
  await find('.printing-panel .sheet-height').fill('420')
  assert(await find('.printing-panel .pdf').isDisabled())
  await find('.printing-panel .sheet-height').fill('100')
  assert.match(await find('.printing-panel .summary').textContent(),/297 × 420/)
  await shown('.printing-panel .frame[aria-busy=false] canvas')
  assert.match(await find('.printing-panel [role=status]').textContent(),/赤い破線/)
  for(const [width,height] of [[360,660],[844,390],[1366,768]]){
    await size(width,height)
    await page.waitForFunction(()=>document.querySelector('.printing-panel').clientWidth===innerWidth)
    for(const selector of ['.pdf','.close','.frame canvas']){
      const box=await find('.printing-panel '+selector).boundingBox()
      assert(box&&box.width>0&&box.height>0&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,selector)
    }
    if(process.env.PRINT_SHOTS){
      const {data}=await session.send('Page.captureScreenshot')
      writeFileSync('/tmp/dialog-'+width+'.png',Buffer.from(data,'base64'))
    }
  }
  await laptop(1366)
  await click('.printing-panel .pager button:last-child')
  await shown('.printing-panel .frame[aria-busy=false]')
  assert.match(await find('.printing-panel .pager > span').textContent(),/^2 \//)
  const download=page.waitForEvent('download')
  await click('.printing-panel .pdf')
  const sheet=await download
  const pdf=readFileSync(await sheet.path())
  assert.equal(pdf.subarray(0,4).toString(),'%PDF')
  assert(pdf.toString('latin1').includes('/Count 7'))
  await find('.printing-panel').waitFor({state:'hidden'})
  await click('nav .printing')
  await shown('.printing-panel .tabs')
  await page.keyboard.press('Escape')
  await find('.printing-panel').waitFor({state:'hidden'})
  console.log('OK  全画面の縦書き印刷、縦横プレビュー、調査用ワークシート7枚のPDFと閲覧復帰')
  for(const width of [683,1366]) {
    await laptop(width)
    await page.waitForFunction(width=>{
      const canvas=document.querySelector('.himotoku > canvas').getBoundingClientRect()
      const bar=document.querySelector('nav').getBoundingClientRect()
      return canvas.right===bar.left && bar.right===width && canvas.height===768
    },width)
    assert.equal(await find('output').textContent(),moved)
    await checkRail()
  }
}
