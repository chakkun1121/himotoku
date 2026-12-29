import assert from 'node:assert/strict'
import { dist, setRevision } from './server.mjs'

export async function testWorkerUpdate({page,find}) {
  const update = () => page.evaluate(async()=>{
    const registration = await navigator.serviceWorker.getRegistration()
    await registration.update()
    const worker = registration.installing || registration.waiting || registration.active
    return new Promise(resolve=>{
      const check = ()=>{if (['activated','redundant'].includes(worker.state)) resolve(worker.state)}
      worker.addEventListener('statechange',check)
      check()
    })
  })
  setRevision('broken')
  assert.equal(await update(),'redundant')
  assert.equal(await page.evaluate(()=>caches.has('himotoku-'+'a'.repeat(16))),false)
  setRevision('new')
  assert.equal(await update(),'activated')
  assert.equal(await find('.degrees').inputValue(),'2')
}

export async function testOffline({page,shown,click,find}, origin, open) {
  if(dist.has('/app-beta/index.html')){
    await page.goto(origin+'/app-beta/')
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/app-beta/sw.js'))
    await page.waitForFunction(async()=> (await caches.keys()).some(key=>key.startsWith('himotoku-beta-')))
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.getRegistration('/app/').then(r=>r.scope)),origin+'/')
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.getRegistration().then(r=>r.scope)),origin+'/app-beta/')
    setRevision('offline')
    await page.reload()
    await shown('.cover')
    console.log('OK  /app-beta/ の専用キャッシュとオフライン起動')
  }
  setRevision('offline')
  const pages = [
    ['/', '.intro', 3],
    ['/download/', '#linux'],
    ['/help', 'ol a[href="/help/view/"]'],
    ['/help/edit/', 'article h1', 4],
    ['/help/view/', 'article h1', 3],
    ['/help/join/', 'article h1', 3],
    ['/help/archive/', 'article h1', 1],
    ['/help/measure/', 'article h1', 2],
    ['/app', '.cover'],
    ['/app/', '.cover']
  ]
  for (const [path,selector,count=0] of pages) {
    await page.goto(origin+path)
    await shown(selector)
    const examples = page.locator('main figure.example')
    assert.equal(await examples.count(),count)
    for (const figure of await examples.all()) {
      const img = figure.locator('img')
      await img.evaluate(node=>node.decode())
      assert.equal(await figure.locator('a:has(img)').getAttribute('href'),await img.getAttribute('src'))
      const source = await figure.locator('figcaption a').getAttribute('href')
      const file = await img.getAttribute('src')
      assert.equal(source,file.endsWith('/iiif.jpg') ? 'https://dl.ndl.go.jp/pid/2541003/1/1'
        : 'https://colbase.nich.go.jp/collection_items/tnm/'+(/\/(viewer|fullscreen)\.jpg$/.test(file)?'A-1530':'A-11871'))
    }
  }
  await page.goto(origin+'/app/?share=oversize')
  await shown('dialog.install-prompt[open]')
  assert.match(await find('dialog.install-prompt[open] p').textContent(),/256 MiB/)
  await click('dialog.install-prompt[open] button')
  await open()
  console.log('OK  不完全な更新の拒否・編集中の更新・オフライン起動')
}
