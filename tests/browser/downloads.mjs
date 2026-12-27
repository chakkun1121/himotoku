import assert from 'node:assert/strict'
import { dist } from './server.mjs'

export async function testDownloads({page,session,size,click,shown,find}, origin) {
  let beta = [], stable = null
  await page.route('https://api.github.com/**',route=>route.fulfill({json:route.request().url().endsWith('/latest') ? stable : beta}))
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
  // A cached v0.5.0 page must never win over an online navigation.
  await page.evaluate(async()=>{
    const key=(await caches.keys()).find(k=>/^himotoku-[a-f0-9]{16}$/.test(k))
    const cache=await caches.open(key)
    const path='/download/index.html'
    const current=await cache.match(path)
    await cache.put('/download-test-backup',current)
    await cache.put(path,new Response('v0.5.0',{headers:{'Content-Type':'text/html'}}))
  })
  await click('.start a[href="/download/"]')
  await page.evaluate(async()=>{
    const key=(await caches.keys()).find(k=>/^himotoku-[a-f0-9]{16}$/.test(k))
    const cache=await caches.open(key)
    await cache.put('/download/index.html',await cache.match('/download-test-backup'))
    await cache.delete('/download-test-backup')
  })
  await shown('#beta-status')
  await page.waitForFunction(()=>document.querySelector('#beta-status').textContent.includes('ありません'))
  const {version} = JSON.parse(dist.get('/version.json'))
  const base = 'https://github.com/chakkun1121/himotoku/releases/download/v'+version+'/'
  const files = await find('a[href*="/download/"]').evaluateAll(items=>items.map(a=>a.href))
  for (const file of ['install.sh','himotoku-iiif.zip','himotoku-macos-universal.zip','himotoku-arm64-debug.apk','himotoku-ios-unsigned.ipa',
    ...['amd64','arm64'].flatMap(cpu=>['himotoku_'+version+'_'+cpu+'.deb','himotoku-'+cpu+'.AppImage']),
    ...['x64','arm64'].map(cpu=>'himotoku-windows-'+cpu+'-setup.exe')])
    assert(files.includes((file.endsWith('.deb')?base:'https://github.com/chakkun1121/himotoku/releases/latest/download/')+file),file)
  stable = {tag_name:'v9.3.0',draft:false,prerelease:false,assets:['amd64','arm64'].map(cpu=>
    ({name:'himotoku_9.3.0_'+cpu+'.deb',state:'uploaded'}))}
  await page.reload()
  await shown('a[href$="himotoku_9.3.0_amd64.deb"]')
  assert.equal(await find('[data-stable]').first().textContent(),'v9.3.0')
  assert.match(await find('[data-deb="arm64"]').getAttribute('href'),/download\/v9.3.0\/himotoku_9.3.0_arm64.deb$/)
  beta = [{prerelease:true,draft:false,tag_name:'v1.2.3-beta.1',assets:[
    {name:'himotoku-beta-v1.2.3-beta.1-windows-x64-setup.exe',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-ios-unsigned.ipa',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-iiif.zip',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-winget.zip',state:'uploaded'},
    {name:'himotoku-beta-v1.2.3-beta.1-linux-amd64.AppImage',state:'uploaded'}]}]
  await page.reload()
  await shown('#beta-links a[href$="-winget.zip"]')
  assert.equal(await find('#beta-links a').count(),5)
  assert.equal(await find('#beta-status').textContent(),'v1.2.3~beta.1')
  assert.match(await find('#beta-links a').first().getAttribute('href'),/download\/v1\.2\.3-beta\.1\//)
  beta.unshift({prerelease:true,draft:false,tag_name:'v1.2.3-beta.2',assets:[
    {name:'himotoku-beta-v1.2.3-beta.2-android-arm64-debug.apk',state:'uploaded'}]})
  await page.reload()
  await shown('#beta-links a[href$=".apk"]')
  assert.equal(await find('#beta-links a').count(),6)
  assert.match(await find('#beta-links a[href$="-winget.zip"]').textContent(),/v1\.2\.3~beta\.1/)
  // Actual API order when the old NSIS beta.9 preceded the Rust beta.16 release.
  beta = [9,8,7,6,5,4,17,16,15].map(n=>{
    const tag_name='v1.2.0-beta.'+n
    const suffix=n===17?'iiif.zip':'windows-x64-setup.exe'
    return {tag_name,prerelease:true,draft:false,assets:[{name:'himotoku-beta-'+tag_name+'-'+suffix,state:'uploaded'}]}
  })
  await page.reload()
  const win='#beta-links a[href$="-x64-setup.exe"]'
  await shown(win)
  assert.match(await find(win).getAttribute('href'),/v1\.2\.0-beta\.16-windows-x64-setup\.exe$/)
  assert.match(await find(win).textContent(),/v1\.2\.0~beta\.16/)
  assert.equal(await find('#beta-status').textContent(),'v1.2.0~beta.17（順次公開中）')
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
