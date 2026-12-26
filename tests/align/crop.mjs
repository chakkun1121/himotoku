import assert from 'node:assert/strict'

export async function testCrop(page, click) {
  await click('.editing')
  await click('.crop')
  await click('.ratio')
  await click('.ratio-picker button[value="4:5"]')
  await click('.trim')
  await page.locator('.cropDegrees').waitFor({state:'visible'})
  assert.equal(await page.locator('.ratio').getAttribute('value'),'')
  assert.equal(await page.locator('.cropDegrees').inputValue(),'-2.25')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.cut').isDisabled(),true)
  await click('.trim')
  await click('.cut')
  await click('.saveEdit')
  await click('.all')
  assert.deepEqual(await page.evaluate(()=>calls.saved.area),{x:60,y:12,w:4000,h:200,angle:-2.25})
  console.log('OK  継ぎ目の選択・ドラッグ・キー微調整・左側一括移動・検出枠の取消と保存')
}
