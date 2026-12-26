import assert from 'node:assert/strict'

export async function testLaunch(page, origin, service) {
  await page.addInitScript(()=>{
    const click=HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click=function(){
      if(['himotoku:','himotoku-beta:'].includes(this.protocol)){
        window.appRequest=this.href
        return
      }
      return click.call(this)
    }
  })
  const source=service.base+'manifest.json'
  const editions=[['app','himotoku'],['app-beta','himotoku-beta']]
  const query=path=>origin+'/'+path+'/?keep=yes&iiif='+encodeURIComponent(source)+'#here'
  const checkLaunch=async scheme=>{
    await page.waitForFunction(()=>!!window.appRequest)
    const request=new URL(await page.evaluate(()=>window.appRequest))
    assert.equal(request.protocol,scheme+':')
    assert.equal(request.searchParams.get('iiif'),source)
  }
  for(const [path,scheme] of editions){
    await page.goto(query(path))
    await page.waitForSelector('.app-choice[open]')
    assert.equal(page.url(),origin+'/'+path+'/?keep=yes#here')
    await page.waitForSelector('.app-choice[open]')
    assert.equal(await page.evaluate(()=>window.appRequest),undefined)
    await page.locator('.app-choice .launch-app').click()
    await checkLaunch(scheme)
    assert.equal(service.manifests,0)
  }
  for(const [path,scheme] of editions){
    const before=service.manifests
    await page.goto(query(path))
    await checkLaunch(scheme)
    await page.waitForSelector('.app-choice[open]')
    assert.equal(service.manifests,before)
    await page.locator('.app-choice .stay-web').click()
    await page.waitForSelector('.reading')
    assert.equal(service.manifests,before+1)
    await page.goto(query(path))
    await page.waitForSelector('.app-choice[open]')
    assert.equal(await page.evaluate(()=>window.appRequest),undefined)
    await page.locator('.app-choice .stay-web').click()
    await page.waitForSelector('.reading')
    await page.locator('nav .open').click()
    await page.locator('.native-open').click()
    await checkLaunch(scheme)
    await page.goto(origin+'/'+path+'/')
    await page.locator('nav .settings').click()
    assert(await page.locator('.prefer-app').isChecked())
    await page.locator('.prefer-app').uncheck()
    assert.equal(await page.evaluate(()=>window.appRequest),undefined)
  }
  await page.goto(origin+'/app/?iiif=javascript%3Aalert%281%29')
  await page.waitForFunction(()=>!location.search)
  assert.equal(page.url(),origin+'/app/')
  await page.reload()
  service.calls.length=0
  console.log('OK  IIIFの自動読込・クエリの除去・通常版とベータ版のアプリ起動先')
}
