import assert from 'node:assert/strict'
import { dist } from './server.mjs'

export async function testDownloads({page,session,size,click,shown,find}, origin) {
  let beta = []
  await page.route('https://api.github.com/**',route=>route.fulfill({json:beta}))
  await page.goto(origin)
  await page.waitForFunction(()=>navigator.serviceWorker.controller !== null)
  await page.waitForFunction(()=>!document.documentElement.classList.contains('emaki-opening'))
  for(const [w,h] of [[1366,768],[375,812],[844,390]]) {
    await size(w,h)
    await page.waitForFunction(([w,h])=>innerWidth===w && innerHeight===h,[w,h])
    await page.evaluate(()=>document.fonts.ready)
    const header=await find('header').boundingBox()
    assert(Math.abs(header.x+header.width-w)<1,JSON.stringify({w,h,header}))
    assert(await find('.example img').evaluateAll(images=>images.length===3 && images.every(img=>img.naturalWidth>0)))
    assert.equal(await find('.example').first().evaluate(el=>getComputedStyle(el).float),'right')
  }
  assert.deepEqual(await find('figure figcaption a').evaluateAll(links=>links.map(a=>a.pathname)),
    ['/collection_items/tnm/A-11871','/collection_items/tnm/A-1530','/collection_items/tnm/A-11871'])
  await click('.start a[href="/download/"]')
  await shown('#beta-status')
  await page.waitForFunction(()=>document.querySelector('#beta-status').textContent.includes('ありません'))
  const {version} = JSON.parse(dist.get('/version.json'))
  const base = 'https://github.com/chakkun1121/himotoku/releases/download/v'+version+'/'
  const files = await find('a[href*="/releases/download/"]').evaluateAll(items=>items.map(a=>a.href))
  for (const file of ['install.sh','himotoku-iiif-ndl.zip','himotoku-macos-universal.zip','himotoku-arm64-debug.apk','himotoku-ios-unsigned.ipa',
    ...['amd64','arm64'].flatMap(cpu=>['himotoku_'+version+'_'+cpu+'.deb','himotoku-'+cpu+'.AppImage']),
    ...['x64','arm64'].map(cpu=>'himotoku-windows-'+cpu+'-setup.exe')])
    assert(files.includes(base+file),file)
  beta = [{prerelease:true,tag_name:'v1.2.3-beta.1',assets:[
    {name:'himotoku-beta-v1.2.3-beta.1-windows-x64-setup.exe',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-ios-unsigned.ipa',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-iiif-ndl.zip',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-winget.zip',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-linux-amd64.AppImage',state:'uploaded'}]}]
  await page.reload()
  await shown('#beta-links a[href$="-winget.zip"]')
  assert.equal(await find('#beta-links a').count(),5)
  assert.equal(await find('#beta-status').textContent(),'v1.2.3~beta.1')
  assert.match(await find('#beta-links a').first().getAttribute('href'),/download\/v1\.2\.3-beta\.1\//)
  beta.unshift({prerelease:true,tag_name:'v1.2.3-beta.2',assets:[
    {name:'himotoku-beta-v1.2.3-beta.2-android-arm64-debug.apk',state:'uploaded'}]})
  await page.reload()
  await shown('#beta-links a[href$=".apk"]')
  assert.equal(await find('#beta-links a').count(),6)
  assert.match(await find('#beta-links a[href$="-winget.zip"]').textContent(),/v1\.2\.3~beta\.1/)
  const ua = await page.evaluate(()=>navigator.userAgent)
  for (const [userAgent,suffix] of [['Android Linux','.apk'],['Windows NT 10.0','x64-setup.exe'],
    ['Windows ARM64','arm64-setup.exe'],['Macintosh','universal.zip'],['Linux','install.sh'],
    ['iPad','/app/'],['CrOS','/app/'],['Unknown','/app/']]) {
    await session.send('Network.setUserAgentOverride',{userAgent})
    await page.reload()
    assert((await find('#recommended').getAttribute('href')).endsWith(suffix),userAgent)
  }
  await session.send('Network.setUserAgentOverride',{userAgent:ua})
  console.log('OK  通常版の配布リンクとベータ版の有無')

}
