import assert from 'node:assert/strict'

const asset = name => ({name,state:'uploaded'})
function release(n, suffixes) {
  const tag_name='v1.2.0-beta.'+n
  return {tag_name,prerelease:true,draft:false,assets:[
    ...suffixes.map(suffix=>asset('himotoku-beta-'+tag_name+'-'+suffix)),asset('SHA256SUMS')
  ]}
}
export async function testReleaseInfo({page,shown,find,click},respond) {
  // The real API listed NSIS beta.9 first, even after Rust beta.16 shipped.
  const beta = [9,8,7,6,5,4,17,16,15].map(n=>release(n,[n===17?'iiif.zip':'windows-x64-setup.exe']))
  const stable={tag_name:'v1.1.0',draft:false,prerelease:false,assets:[
    asset('himotoku_1.1.0_amd64.deb'),asset('himotoku_1.1.0_arm64.deb')
  ]}
  respond(stable,beta)
  await page.reload()
  const win='#beta-links a[href$="-x64-setup.exe"]'
  await shown(win)
  await shown('#refresh-releases:enabled')
  assert.match(await find(win).getAttribute('href'),/v1\.2\.0-beta\.16-windows-x64-setup\.exe$/)
  assert.match(await find(win).textContent(),/v1\.2\.0~beta\.16/)
  assert.equal(await find('#beta-status').textContent(),'v1.2.0~beta.17（順次公開中）')
  assert.equal(await find('[data-asset]').isVisible(),false)
  assert.deepEqual(await find('[data-beta]').allTextContents(),['v1.2.0~beta.17','v1.2.0~beta.17'])
  assert.deepEqual(await find('[data-stable]').allTextContents(),['v1.1.0','v1.1.0'])
  assert.match(await find('[data-notes="stable"]').getAttribute('href'),/tag\/v1\.1\.0$/)
  assert.match(await find('[data-notes="beta"]').getAttribute('href'),/tag\/v1\.2\.0-beta\.17$/)
  assert.match(await find('[data-hashes]').getAttribute('href'),/v1\.2\.0-beta\.17\/SHA256SUMS$/)
  const next=release(18,['iiif.zip','windows-x64-setup.exe'])
  respond({...stable,tag_name:'v1.2.0',assets:[asset('himotoku-iiif.zip')]},[...beta,next])
  await click('#refresh-releases')
  await shown('#beta-links a[href$="beta.18-windows-x64-setup.exe"]')
  await shown('[data-asset]')
  assert.equal(await find('#beta-links a').count(),2)
  assert.equal(await find('#beta-status').textContent(),'v1.2.0~beta.18')
  assert.deepEqual(await find('[data-stable]').allTextContents(),['v1.2.0','v1.2.0'])
  assert.match(await find('[data-notes="beta"]').getAttribute('href'),/tag\/v1\.2\.0-beta\.18$/)
  respond(null,null)
  await click('#refresh-releases')
  await page.waitForFunction(()=>document.querySelector('#release-notice').textContent.includes('古い'))
  assert.equal(await find('#beta-links a').count(),2)
  respond(stable,[])
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.waitForFunction(()=>document.querySelector('#beta-status').textContent.includes('ありません'))
  assert.equal(await find('#beta-info').isVisible(),false)
  assert.equal(await find('#beta-links a').count(),0)
  assert.equal(await find('#release-notice').textContent(),'')
  console.log('OK  通常版とベータ版の配布情報、順次公開、手動更新、取得エラーからの復帰')
}
