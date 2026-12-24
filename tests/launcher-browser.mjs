import assert from 'node:assert/strict'

export async function testLauncher(context,origin){
  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  try {
    await page.addInitScript(()=>{
      sessionStorage.setItem('emaki-opening-seen','1')
      window.launches=[]
      const click=HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click=function(){
        if(this.protocol==='himotoku:'||this.protocol==='web+himotoku:'){
          window.launches.push(this.href)
          return
        }
        return click.call(this)
      }
      Object.defineProperty(navigator,'getInstalledRelatedApps',{value:async()=>{
        window.checked=true
        return [{platform:'webapp',url:location.origin+(sessionStorage.installed?'':'/app-beta')+'/manifest.webmanifest'}]
      }})
      Object.defineProperty(navigator,'install',{configurable:true,value:async()=>{
        window.launches.push('pwa')
        if(sessionStorage.reject)throw new Error('cancelled')
      }})
    })
    const home=async()=>{
      await page.goto(origin)
      await page.waitForFunction(()=>window.checked)
    }
    const open=()=>page.locator('.start [data-open-app]').click()
    const chooser=page.locator('.app-choice[open]')
    const launches=()=>page.evaluate(()=>window.launches)
    await home()
    await open()
    await chooser.waitFor()
    assert.deepEqual(await launches(),[])
    await chooser.locator('.launch-app').click()
    assert.deepEqual(await launches(),['himotoku://open'])
    await page.evaluate(()=>sessionStorage.installed='1')
    await home()
    await page.locator('footer [data-open-app]').click()
    assert.deepEqual(await launches(),['himotoku://open'])
    await chooser.locator('.stay-web').click()
    await page.waitForURL(origin+'/app/')
    await home()
    await open()
    assert.deepEqual(await launches(),['pwa'])
    assert(!await chooser.isVisible())
    await page.evaluate(()=>sessionStorage.reject='1')
    await open()
    await chooser.waitFor()
    await page.keyboard.press('Escape')
    await chooser.waitFor({state:'detached'})
    await page.evaluate(()=>Object.defineProperty(navigator,'install',{value:undefined}))
    await open()
    assert.deepEqual(await launches(),['pwa','pwa','web+himotoku:open'])
    await chooser.locator('.stay-web').click()
    await page.waitForURL(origin+'/app/')
    console.log('OK  トップの起動選択、通常版の記憶、PWA 検出と起動失敗時の Web 版')
  }finally{await page.close()}
}
