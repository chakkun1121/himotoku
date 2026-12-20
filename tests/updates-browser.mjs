import assert from 'node:assert/strict'
import {build} from 'vite'

// Exercise the native-only UI without contacting GitHub or launching an OS browser.
export async function testUpdates(browser,origin) {
  const [{output}] = await build({configFile:false,logLevel:'silent',
    build:{lib:{entry:'src/updates.ts',formats:['iife'],name:'Updates'},write:false}})
  const page = await browser.newPage()
  try {
    await page.route(origin+'/updates-test',route=>route.fulfill({contentType:'text/html',
      body:'<main><small class="build-label"></small><div class="options"><small class="build-label"></small></div></main>'}))
    let calls = 0
    await page.route('https://api.github.com/**',route=>{
      calls++
      return route.fulfill({json:[{tag_name:'v0.6.0-beta.10',draft:false,prerelease:true}]})
    })
    async function start(){
      await page.goto(origin+'/updates-test')
      await page.addScriptTag({content:output[0].code})
      await page.evaluate(()=>window.Updates.setupUpdates({version:'0.6.0-beta.9',channel:'beta'},
        async tag=>{window.openedTag=tag}))
    }
    await start()
    const link = page.locator('main > small a')
    await link.click({timeout:5000})
    assert.equal(await page.evaluate(()=>window.openedTag),'v0.6.0-beta.10')
    assert.equal(await link.getAttribute('href'),'https://github.com/chakkun1121/himotoku/releases/tag/v0.6.0-beta.10')
    await start()
    assert.equal(await link.count(),1)
    assert.equal(calls,1)
    await page.locator('input').uncheck()
    await start()
    assert.equal(await link.count(),0)
    await page.locator('button').click()
    await link.waitFor({timeout:5000})
    assert.equal(calls,2)
    console.log('OK  アプリの更新通知・リンク・キャッシュ・自動確認の停止・手動確認')
  } finally {await page.close()}
}
