import assert from 'node:assert/strict'

export async function testNdlExample(page, origin, {base}) {
  const credit=page.locator('.iiif-credit')
  await page.route('https://dl.ndl.go.jp/api/iiif/2541003/manifest.json',route=>route.fulfill({
    headers:{'access-control-allow-origin':'*'},json:{
      label:'百鬼夜行絵巻',attribution:'国立国会図書館 National Diet Library, JAPAN',
      sequences:[{canvases:Array.from({length:32},(_,i)=>({images:[{resource:{
        '@id':base+i+'/full/full/0/default.jpg',width:6713,height:8165,
        service:{'@id':base+i,profile:'http://iiif.io/api/image/2/level1.json'}
      }}]}))}]
    }
  }))
  await page.goto(origin+'/app/')
  await page.locator('.cover .open').click()
  await page.locator('.open-panel .remote').click()
  await page.locator('.ndl-example').click()
  await credit.waitFor()
  assert.equal(await credit.textContent(),'百鬼夜行絵巻出典　国立国会図書館')
  await page.waitForFunction(()=>document.querySelector('output').textContent==='49.0%')
  await credit.click()
  assert((await page.locator('.image-details .tag-list').textContent()).includes('146679 × 8453 px'))
  await page.locator('.image-details header button').click()
  await page.keyboard.press('Home')
  await page.waitForFunction(()=>document.querySelector('output').textContent==='0.0%')
  console.log('OK  IIIF の出典表示と国立国会図書館の例')
}
