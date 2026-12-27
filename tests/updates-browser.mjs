import {testPreferences} from "./preferences-browser.mjs"
import {testWindowsUpdate} from "./windows-update-browser.mjs"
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
    const apk='himotoku-beta-v0.6.0-beta.10-android-arm64-debug.apk'
    let calls = 0
    await page.route('https://api.github.com/**',route=>{
      calls++
      return route.fulfill({json:[{tag_name:'v0.6.0-beta.10',draft:false,prerelease:true,assets:[{name:apk,state:"uploaded"}]}]})
    })
    async function start(){
      await page.goto(origin+'/updates-test')
      await page.addScriptTag({content:output[0].code})
      await page.evaluate(()=>window.Updates.setupUpdates({version:'0.6.0-beta.9',channel:'beta',platform:'android'},
        async tag=>{window.openedTag=tag}))
    }
    await page.goto(origin+'/updates-test')
    await page.addScriptTag({content:output[0].code})
    await page.evaluate(async()=>{
      if(!await window.Updates.needsUpdateCheck(async()=>'deb')) window.Updates.showAptNotice()
    })
    assert.match(await page.locator('.options section').textContent(), /更新APT でアップデートしてください/)
    assert.equal(await page.locator('.options :is(input,button,a)').count(),0)
    assert.equal(calls,0)
    await start()
    const link = page.locator('main > small a')
    await link.click({timeout:5000})
    assert.equal(await page.evaluate(()=>window.openedTag),'v0.6.0-beta.10')
    assert.equal(await link.getAttribute('href'),'https://github.com/chakkun1121/himotoku/releases/download/v0.6.0-beta.10/'+apk)
    await start()
    assert.equal(await link.count(),1)
    const settingsLink=page.locator('.options section a')
    assert.equal(await settingsLink.getAttribute('href'),await link.getAttribute('href'))
    await settingsLink.click()
    assert.equal(await page.evaluate(()=>window.openedTag),'v0.6.0-beta.10')
    assert.equal(calls,1)
    await page.locator('input').uncheck()
    await start()
    assert.equal(await link.count(),0)
    await page.locator('button').click()
    await link.waitFor({timeout:5000})
    assert.equal(calls,2)
    console.log('OK  アプリの更新通知・リンク・キャッシュ・自動確認の停止・手動確認')
    const [linux]=await build({configFile:false,logLevel:'silent',
      build:{lib:{entry:'src/linux-renderer.ts',formats:['iife'],name:'Renderer'},write:false}})
    await page.addScriptTag({content:linux.output[0].code})
    await page.evaluate(async()=>{
      document.querySelector('.options').classList.add('settings-body')
      await window.Renderer.setupRenderer(async enabled=>{
        if(enabled===true)throw Error('write failed')
        return enabled ?? true
      })
    })
    const setting=page.getByRole('checkbox',{name:'軽量描画'})
    assert(await setting.isChecked())
    await setting.uncheck()
    assert.match(await page.locator('section').last().textContent(),/保存しました/)
    await setting.click()
    assert(!await setting.isChecked())
    assert.match(await page.locator('section').last().textContent(),/保存できません/)
    console.log('OK  Linux の軽量描画の初期状態・解除・保存失敗時の復元')
    await testWindowsUpdate(page,origin,output[0].code)
    await testPreferences(page,origin)
  } finally {await page.close()}
}
