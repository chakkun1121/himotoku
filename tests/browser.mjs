import { testAlignment } from './align-browser.mjs'
import { testIIIF } from './iiif-browser.mjs'
// Run against the production bundle on a fresh loopback origin. No external files
// or remote releases are necessary, and the test never installs a package.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'

const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.webmanifest':'application/manifest+json', '.png':'image/png', '.json':'application/json',
  '.ttf':'font/ttf', '.woff2':'font/woff2'}
const dist = new Map(readdirSync('dist', {recursive:true, withFileTypes:true})
  .filter(entry=>entry.isFile()).map(entry=>{
    const path = (entry.parentPath + '/' + entry.name).replaceAll('\\','/')
    return [path.slice('dist'.length),readFileSync(path)]
  }))
let revision = 'initial'
const server = createServer((req,res) => {
  let path = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  if (path.endsWith('/')) path += 'index.html'
  let body = dist.get(path)
  if (!body || revision === 'offline') return res.writeHead(503).end()
  if (path === '/sw.js' && revision !== 'initial') {
    const hash = revision === 'broken' ? 'a'.repeat(16) : 'b'.repeat(16)
    body = body.toString().replace(/himotoku-[a-f0-9]{16}/, 'himotoku-'+hash)
  }
  if (path === '/guide.css' && revision === 'broken') body = 'stale content'
  res.writeHead(200, {'Content-Type':types[extname(path)] ?? 'application/octet-stream','Cache-Control':'no-store'})
  res.end(body)
})

async function run() {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin = 'http://127.0.0.1:'+server.address().port
  const browser = process.env.HIMOTOKU_CDP_URL
    ? await chromium.connectOverCDP(process.env.HIMOTOKU_CDP_URL)
    : await chromium.launch({channel:'chrome', headless:false, args:['--password-store=basic']})
  const context = browser.contexts()[0] ?? await browser.newContext()
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  const size = (width,height)=>session.send('Emulation.setDeviceMetricsOverride',
    {width,height,mobile:true,deviceScaleFactor:2})
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:true})
  await size(844,390)
  page.setDefaultTimeout(10000)
  const find = selector=>page.locator(selector)
  const click = selector=>find(selector).click()
  const shown = selector=>find(selector).waitFor({state:'visible'})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  let beta = []
  await page.route('https://api.github.com/**',route=>route.fulfill({json:beta}))
  await page.goto(origin)
  await page.waitForFunction(()=>navigator.serviceWorker.controller !== null)
  await click('.start a[href="/download/"]')
  await shown('#beta-status')
  await page.waitForFunction(()=>document.querySelector('#beta-status').textContent.includes('ありません'))
  const {version} = JSON.parse(dist.get('/version.json'))
  const base = 'https://github.com/chakkun1121/himotoku/releases/download/v'+version+'/'
  const files = await find('a[href*="/releases/download/"]').evaluateAll(items=>items.map(a=>a.href))
  for (const file of ['install.sh','himotoku-macos-universal.zip','himotoku-arm64-debug.apk',
    ...['amd64','arm64'].flatMap(cpu=>['himotoku_'+version+'_'+cpu+'.deb','himotoku-'+cpu+'.AppImage']),
    ...['x64','arm64'].map(cpu=>'himotoku-windows-'+cpu+'-setup.exe')])
    assert(files.includes(base+file),file)
  beta = [{prerelease:true,tag_name:'v1.2.3-beta.1',assets:[
    {name:'himotoku-beta-v1.2.3-beta.1-linux-amd64.AppImage',state:'uploaded'}]}]
  await page.reload()
  await shown('#beta-links a')
  assert.equal(await find('#beta-links a').count(),1)
  assert.equal(await find('#beta-status').textContent(),'v1.2.3~beta.1')
  assert.match(await find('#beta-links a').getAttribute('href'),/download\/v1\.2\.3-beta\.1\//)
  console.log('OK  通常版の配布リンクとベータ版の有無')

  await page.goto(origin+'/app/')
  async function checkRail(inset=0) {
    const toggle = await find('.toggle').boundingBox()
    const rail = await find('nav').boundingBox()
    assert.equal(toggle.x,rail.x)
    assert.equal(toggle.width+inset,rail.width)
    assert.equal(await find('.toggle').evaluate(el=>getComputedStyle(el).boxShadow),'none')
    return toggle
  }
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:false})
  await size(1280,800)
  const desktop = await checkRail()
  assert.equal(desktop.y+desktop.height,800)
  await click('.toggle')
  assert.deepEqual(await find('.toggle').boundingBox(),desktop)
  await click('.toggle')
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:true})
  await size(844,390)
  console.log('OK  PC の開閉ボタンがバーの幅と下端に一致し、畳んでも動かない')
  const png = await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=2400
    canvas.height=120
    return canvas.toDataURL().split(',')[1]
  })
  const file = {name:'scroll.png', mimeType:'image/png', buffer:Buffer.from(png,'base64')}
  async function open() {
    const chooser = page.waitForEvent('filechooser')
    await click('.cover .open')
    await (await chooser).setFiles(file)
    await shown('.reading')
  }
  await open()
  assert(!await find('.navigation').isVisible())
  await page.keyboard.press('ArrowLeft')
  const progress = await find('output').textContent()
  assert.notEqual(progress,'0.0%')
  await click('.settings')
  assert(!await find('nav').isVisible())
  for (const name of ['minimap','scrollbar']) {
    assert(!await find('.show-'+name).isChecked())
    await find('.show-'+name).check()
  }
  await click('.back')
  await page.waitForURL(origin+'/app/')
  assert.equal(await find('output').textContent(),progress)
  await click('.settings')
  await page.goBack()
  await shown('.reading:not(.settings-page)')
  assert.equal(await find('output').textContent(),progress)
  await page.reload()
  await open()
  await shown('.minimap')
  await shown('.scrollbar')
  console.log('OK  設定の初期値・保存・戻る操作・進行率')

  await click('.fullscreen')
  await shown('.touch-fullscreen .collapsed .toggle')
  for (const [width,height,right,bottom] of [[844,390,0,0],[844,390,64,38],[375,812,0,40]]) {
    await size(width,height)
    await page.evaluate(([right,bottom])=>{
      document.documentElement.style.setProperty('--native-right',right+'px')
      document.documentElement.style.setProperty('--native-bottom',bottom+'px')
    },[right,bottom])
    await page.waitForFunction(()=>{
      const root=document.querySelector(".reading")
      return root.querySelector("canvas").clientHeight+root.querySelector(".navigation").offsetHeight===root.clientHeight
    })
    const closed = await find('.toggle').boundingBox()
    for(const open of [false,true]) {
      const toggle = await find('.toggle').boundingBox()
      if (open) assert.deepEqual(await checkRail(Math.max(right,24)),closed)
      const map = await find('.minimap').boundingBox()
      assert(toggle.x+toggle.width <= width-Math.max(right,24))
      assert(toggle.y+toggle.height <= map.y+.5)
      assert.equal(await find('nav').isVisible(),open)
      assert(toggle.y+toggle.height <= height-Math.max(bottom,24))
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',
        touchPoints:[{x:toggle.x+5,y:toggle.y+5}]})
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await shown(open?'.collapsed .toggle':'nav')
    }
  }
  await click('.toggle')
  await click('.fullscreen')
  await shown('.himotoku:not(.touch-fullscreen)')
  console.log('OK  縦横の全画面・切り欠き・右下ボタンの開閉')

  // Simulate changing Android system insets and window dimensions together.
  for (const [w,h,x,y] of [[844,390,31,12],[375,812,0,35],[680,320,14,16],[375,812,0,0]]) {
    await size(w,h)
    await page.evaluate(([x,y])=>{
      const html=document.documentElement
      html.classList.add('android')
      html.style.setProperty('--frame-left',x+'px')
      html.style.setProperty('--frame-bottom',y+'px')
    },[x,y])
    await page.waitForFunction(([w,h,x,y])=>{
      const root=document.querySelector('.reading')
      const rect=root.getBoundingClientRect()
      const canvas=root.querySelector('canvas')
      return rect.x===x && rect.y===0 && rect.right===w && rect.bottom===h-y &&
        canvas.clientWidth+root.querySelector('nav').offsetWidth===rect.width &&
        canvas.clientHeight+root.querySelector('.navigation').offsetHeight===rect.height
    },[w,h,x,y])
  }
  await page.evaluate(()=>document.documentElement.classList.remove('android'))
  console.log('OK  Android のウィンドウとシステムバーのサイズ変更後の表示範囲')
  await click('.editing')
  assert(!await find('nav .remote').isVisible())
  const rotate = async degrees=>{
    await find('.degrees').fill(String(degrees))
    await find('.degrees').blur()
  }
  await rotate(2)
  await click('.confirmEdit')
  await click('.editing')
  await rotate(4)
  await click('.cancelEdit')
  await click('.editing')
  assert.equal(await find('.degrees').inputValue(),'2')
  console.log('OK  編集結果の適用とキャンセル')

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
  revision = 'broken'
  assert.equal(await update(),'redundant')
  assert.equal(await page.evaluate(()=>caches.has('himotoku-'+'a'.repeat(16))),false)
  revision = 'new'
  assert.equal(await update(),'activated')
  assert.equal(await find('.degrees').inputValue(),'2')
  await testIIIF(page,origin)
  revision = 'offline'
  for (const [path,selector] of [['/','.intro'],['/download/','#linux'],['/app','.cover'],['/app/','.cover']]) {
    await page.goto(origin+path)
    await shown(selector)
  }
  await open()
  console.log('OK  不完全な更新の拒否・編集中の更新・オフライン起動')
  await page.goto(origin+'/app/')
  await page.evaluate(()=>{
    const form = document.createElement('form')
    form.action='/share'
    form.method='post'
    form.enctype='multipart/form-data'
    const input = document.createElement('input')
    input.name='images'
    input.type='file'
    form.append(input)
    document.body.append(form)
  })
  await find('input[name=images]').setInputFiles(file)
  await page.evaluate(()=>document.querySelector('input[name=images]').form.submit())
  await shown('.reading')
  assert.equal(page.url(),origin+'/app/')
  assert.match(await page.title(), /scroll\.png/)
  await testAlignment(page)
  assert.deepEqual(errors,[])
  console.log('OK  オフラインでの共有画像の受け取りとファイル名表示')
}
run().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)})
