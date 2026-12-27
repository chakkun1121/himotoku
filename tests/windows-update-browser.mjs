import assert from 'node:assert/strict'

export async function testWindowsUpdate(page,origin,code){
  const tag='v1.2.0-beta.12'
  await page.unroute('https://api.github.com/**')
  await page.route('https://api.github.com/**',route=>route.fulfill({json:[{
    tag_name:tag,draft:false,prerelease:true,
    assets:[{name:'himotoku-beta-'+tag+'-windows-arm64-setup.exe',state:'uploaded'}]
  }]}))
  for(const automatic of [false,true]){
    await page.goto(origin+'/updates-test')
    await page.addScriptTag({content:code})
    await page.evaluate(automatic=>{
      localStorage.clear()
      window.calls=[]
      window.Updates.setupUpdates({
        channel:'beta',version:'1.2.0-beta.11',platform:'desktop',suffix:'windows-arm64-setup.exe'
      },async tag=>{window.calls.push(tag)},{
        automatic,configure:async value=>{window.calls.push(value);return value},
        restart:async()=>{window.calls.push('restart')}
      })
    },automatic)
    const link=page.locator('main > small a')
    await link.waitFor({timeout:5000})
    if(!automatic){
      assert.deepEqual(await page.evaluate(()=>window.calls),[])
      await link.click()
    }
    assert.equal(await link.textContent(),'再起動して更新')
    if(automatic){
      await page.getByLabel('終了時に自動更新').uncheck()
      assert.equal(await link.textContent(),'更新を準備')
      assert.deepEqual(await page.evaluate(()=>window.calls),[tag,false])
    }else{
      await page.evaluate(()=>document.body.classList.add('edit-mode'))
      await link.click()
      assert.deepEqual(await page.evaluate(()=>window.calls),[tag])
      await page.evaluate(()=>document.body.classList.remove('edit-mode'))
      await link.click()
      assert.deepEqual(await page.evaluate(()=>window.calls),[tag,'restart'])
    }
  }
  console.log('OK  Windows の自動更新・手動更新・解除・編集時の再起動抑止')
}
