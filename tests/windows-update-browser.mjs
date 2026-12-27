import assert from 'node:assert/strict'

export async function testWindowsUpdate(page,origin,code){
  const tag='v1.2.0-beta.12'
  let requests=0
  await page.unroute('https://api.github.com/**')
  await page.route('https://api.github.com/**',route=>{requests++;return route.fulfill({json:[{
    tag_name:tag,draft:false,prerelease:true,
    assets:[{name:'himotoku-beta-'+tag+'-windows-arm64-setup.exe',state:'uploaded'}]
  }]})})
  for(const automatic of [false,true]){
    await page.goto(origin+'/updates-test')
    await page.addScriptTag({content:code})
    await page.evaluate(automatic=>{
      localStorage.clear()
      window.calls=[]
      window.restricted=automatic
      window.setInterval=(fn,ms)=>{if(ms===3600000)window.poll=fn}
      window.Updates.setupUpdates({
        channel:'beta',version:'1.2.0-beta.11',platform:'desktop',suffix:'windows-arm64-setup.exe'
      },async tag=>{window.calls.push(tag)},{
        unrestricted:async()=>!window.restricted,
        automatic,configure:async value=>{window.calls.push(value);return value},
        restart:async()=>{window.calls.push('restart')}
      })
    },automatic)
    const link=page.locator('main > small a')
    await link.waitFor({timeout:5000})
    const notice=page.locator('.update-notice')
    if(automatic){
      await notice.getByText(/保留/).waitFor({timeout:3000})
      assert.deepEqual(await page.evaluate(()=>window.calls),[])
      await page.evaluate(()=>{window.restricted=false;window.poll()})
    }else{
      assert.deepEqual(await page.evaluate(()=>window.calls),[])
      await link.click()
    }
    await notice.getByText(/最新版があります/).waitFor({timeout:3000})
    assert.equal(await link.textContent(),'再起動して更新')
    if(automatic){
      await notice.getByText('あとで').click()
      await page.evaluate(()=>window.poll())
      await page.getByRole('button',{name:'今すぐ確認'}).waitFor()
      await page.waitForFunction(()=>!document.querySelector('.options button').disabled)
      assert.equal(requests,4)
      assert.equal(await notice.count(),0)
      await page.getByLabel('更新を自動ダウンロード').uncheck()
      assert.equal(await link.textContent(),'再起動して更新')
      assert.deepEqual(await page.evaluate(()=>window.calls),[tag,false])
      await page.getByLabel('起動時と一時間ごとに確認').uncheck()
      await page.evaluate(()=>window.poll())
      assert.equal(requests,4)
    }else{
      await page.evaluate(()=>document.body.classList.add('edit-mode'))
      await notice.getByText('再起動して更新').click()
      assert.deepEqual(await page.evaluate(()=>window.calls),[tag])
      await page.evaluate(()=>document.body.classList.remove('edit-mode'))
      await notice.getByText('再起動して更新').click()
      assert.deepEqual(await page.evaluate(()=>window.calls),[tag,'restart'])
    }
  }
  console.log('OK  Windows の起動時・毎時確認、回線制限、手動取得、延期、編集時の再起動抑止')
}
