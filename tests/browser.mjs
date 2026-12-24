import { testLauncher } from './launcher-browser.mjs'
import { testUpdates } from './updates-browser.mjs'
import { testAlignment } from './align-browser.mjs'
import { testIIIF } from './iiif-browser.mjs'
// Run against the production bundle on a fresh loopback origin. No external files
// or remote releases are necessary, and the test never installs a package.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'

const types = {'.jpg':'image/jpeg','.wasm':'application/wasm', '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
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
  await testUpdates(browser,origin)
  const context = browser.contexts()[0] ?? await browser.newContext()
  await testLauncher(context,origin)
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

  await page.goto(origin+'/app/')
  await shown('nav .help')
  await page.evaluate(()=>{window.helpUrls=[];window.open=url=>window.helpUrls.push(url)})
  await click('nav .help')
  await page.keyboard.press('F1')
  assert.deepEqual(await page.evaluate(()=>window.helpUrls),['/help/','/help/'])
  await page.keyboard.press('Control+/')
  await shown('.shortcut-guide[open]')
  assert.equal(await find('.shortcut-guide kbd').first().evaluate(el=>getComputedStyle(el).writingMode),'vertical-rl')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+,')
  await shown('.options')
  await click('.shortcuts')
  await shown('.shortcut-guide[open]')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>!location.hash)
  await page.keyboard.press('o')
  await shown('.open-panel')
  await click('.remote')
  await find('.address').focus()
  await page.keyboard.type('honest')
  assert.equal(await find('.address').inputValue(),'honest')
  assert(!await find('.himotoku').evaluate(el=>el.classList.contains('night')))
  await page.keyboard.press('Escape')
  console.log('OK  ショートカット一覧と設定・入力欄での誤作動防止')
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
  async function centered(selector) {
    await shown(selector)
    const panel=await find(selector).boundingBox()
    const rail=await find('nav').boundingBox()
    assert(Math.abs(panel.x+panel.width/2-rail.x/2)<1,selector)
    assert(Math.abs(panel.y+panel.height/2-rail.height/2)<1,selector)
    assert(panel.x>=0 && panel.y>=0 && panel.x+panel.width<=rail.x)
    assert(!await find('.cover').isVisible())
  }
  for (const [width,height] of [[360,660],[844,390]]) {
    await size(width,height)
    await click('.cover .open')
    await centered('.open-panel')
    await click('.remote')
    await centered('.remote-panel')
    await click('.back-remote')
    await click('.history')
    await centered('.history-panel')
    await click('.back-open')
    await click('.close-open')
    await shown('.cover')
  }
  console.log('OK  起動画面の開く・IIIF・履歴を縦横とも中央に配置')
  const png = await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=2400
    canvas.height=120
    canvas.getContext("2d").fillRect(0,0,2400,120)
    return canvas.toDataURL().split(',')[1]
  })
  const file = {name:'scroll.png', mimeType:'image/png', buffer:Buffer.from(png,'base64')}
  async function open() {
    await click('.cover .open')
    await shown('.open-panel')
    const chooser = page.waitForEvent('filechooser')
    await click('.local-file')
    await (await chooser).setFiles(file)
    await shown('.reading')
  }
  // Chromebook-sized laptop and split windows. This exercises the PWA in
  // desktop Chrome, without claiming to emulate the ChromeOS file manager.
  const laptop = width=>session.send('Emulation.setDeviceMetricsOverride',
    {width,height:768,mobile:false,deviceScaleFactor:1})
  await laptop(1366)
  await open()
  await page.keyboard.press('ArrowLeft')
  const moved = await find('output').textContent()
  assert.notEqual(moved,'0.0%')
  await page.keyboard.press('End')
  assert.equal(await find('output').textContent(),'100.0%')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await find('output').textContent(),moved)
  await page.keyboard.press('Control+p')
  await shown('.printing-panel')
  await shown('.printing-panel .frame canvas')
  assert.equal(await find('.printing-panel .tabs span').first().evaluate(e=>getComputedStyle(e).writingMode),'vertical-rl')
  await find('.printing-panel select').nth(2).selectOption('2')
  await find('.printing-panel [name=printMode]').last().check()
  const gridDownload=page.waitForEvent('download')
  await click('.printing-panel div:has(> .slider) .calibrate')
  await shown('.printing-panel .calibration')
  assert.match(await find('.printing-panel .calibration').textContent(),/作品と同じ用紙/)
  const reference=readFileSync(await (await gridDownload).path()).toString('latin1')
  assert(reference.startsWith('%PDF')&&reference.includes('/Count 1'))
  await find('.printing-panel .measured').fill('98')
  assert.equal(await find('.printing-panel .correction').inputValue(),'102.0408')
  await click('.printing-panel .apply')
  assert.match(await find('.printing-panel .edit-correction').textContent(),/102.04%/)
  await click('.printing-panel .tabs button:last-child')
  await shown('.printing-panel [name=wsMemo]:checked')
  await click('.printing-panel .edit-correction')
  await find('.printing-panel .correction').fill('100')
  await click('.printing-panel .apply')
  const range=find('.printing-panel input[type=range]').first()
  await range.scrollIntoViewIfNeeded()
  const track=await range.boundingBox()
  assert(track.height>track.width)
  await page.mouse.click(track.x+track.width/2,track.y+track.height*.2)
  assert(Number(await range.inputValue())>1)
  await page.mouse.click(track.x+track.width/2,track.y+track.height*.8)
  assert(Number(await range.inputValue())<1)
  await find('.printing-panel select').first().selectOption('a3')
  await find('.printing-panel select').nth(1).selectOption('portrait')
  await find('.printing-panel .sheet-height').fill('420')
  assert(await find('.printing-panel .pdf').isDisabled())
  await find('.printing-panel .sheet-height').fill('100')
  assert.match(await find('.printing-panel .summary').textContent(),/297 × 420/)
  await shown('.printing-panel .frame[aria-busy=false] canvas')
  assert.match(await find('.printing-panel [role=status]').textContent(),/赤い破線/)
  for(const [width,height] of [[360,660],[844,390],[1366,768]]){
    await size(width,height)
    await page.waitForFunction(()=>document.querySelector('.printing-panel').clientWidth===innerWidth)
    for(const selector of ['.pdf','.close','.frame canvas']){
      const box=await find('.printing-panel '+selector).boundingBox()
      assert(box&&box.width>0&&box.height>0&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,selector)
    }
    if(process.env.PRINT_SHOTS){
      const {data}=await session.send('Page.captureScreenshot')
      const {writeFileSync}=await import('node:fs')
      writeFileSync('/tmp/dialog-'+width+'.png',Buffer.from(data,'base64'))
    }
  }
  await laptop(1366)
  await click('.printing-panel .pager button:last-child')
  await shown('.printing-panel .frame[aria-busy=false]')
  assert.match(await find('.printing-panel .pager > span').textContent(),/^2 \//)
  const download=page.waitForEvent('download')
  await click('.printing-panel .pdf')
  const sheet=await download
  const pdf=readFileSync(await sheet.path())
  assert.equal(pdf.subarray(0,4).toString(),'%PDF')
  assert(pdf.toString('latin1').includes('/Count 7'))
  await find('.printing-panel').waitFor({state:'hidden'})
  await click('nav .printing')
  await shown('.printing-panel .tabs')
  await page.keyboard.press('Escape')
  await find('.printing-panel').waitFor({state:'hidden'})
  console.log('OK  全画面の縦書き印刷、縦横プレビュー、調査用ワークシート7枚のPDFと閲覧復帰')
  for(const width of [683,1366]) {
    await laptop(width)
    await page.waitForFunction(width=>{
      const canvas=document.querySelector('.himotoku > canvas').getBoundingClientRect()
      const bar=document.querySelector('nav').getBoundingClientRect()
      return canvas.right===bar.left && bar.right===width && canvas.height===768
    },width)
    assert.equal(await find('output').textContent(),moved)
    await checkRail()
  }
  await page.keyboard.press('Home')
  await session.send('Input.synthesizePinchGesture',
    {x:320,y:300,scaleFactor:1.6,gestureSourceType:'mouse'})
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  assert.notEqual(await find('output').textContent(),'0.0%')
  const shifts=await page.evaluate(async()=>{
    const canvas=document.querySelector('main > canvas')
    const ctx=canvas.getContext('2d')
    const translate=ctx.translate
    const positions=[]
    ctx.translate=function(x,y){
      if(positions.at(-1)===null) positions[positions.length-1]=[x,y]
      translate.call(this,x,y)
    }
    try {
      for(const delta of [{deltaY:20},{deltaX:-20}]){
        positions.push(null)
        canvas.dispatchEvent(new WheelEvent('wheel',{...delta,shiftKey:true,cancelable:true}))
        await new Promise(requestAnimationFrame)
      }
    } finally {ctx.translate=translate}
    return positions
  })
  assert.equal(shifts[0][0],shifts[1][0])
  assert.equal(shifts[1][1]-shifts[0][1],20)
  await page.keyboard.press('Home')
  console.log('OK  デスクトップ Chrome で 1366×768、半幅、矢印キー、ピンチ操作')
  await size(844,390)
  await page.waitForFunction(()=>document.querySelector('.himotoku > canvas').clientWidth===802)
  const rail = await find('nav').boundingBox()
  const pinch = x=>session.send('Input.synthesizePinchGesture',
    {x, y:180, scaleFactor:1.8, gestureSourceType:'mouse'})
  await pinch(Math.floor(rail.x+rail.width/2))
  assert.equal(await find('output').textContent(),'0.0%')
  await pinch(250)
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  assert.deepEqual(await find('nav').boundingBox(),rail)
  assert.notEqual(await find('output').textContent(),'0.0%')
  await page.keyboard.press('Home')
  const scales = await page.evaluate(railX=>{
    const progress = ()=>document.querySelector('output').textContent
    const native = x=>window.dispatchEvent(new CustomEvent('himotoku-pinch',{detail:[2,x,180]}))
    native(railX)
    const initial=progress()
    native(250)
    const enlarged=progress()
    const canvas=document.querySelector('.himotoku > canvas')
    const gesture=(type,scale)=>canvas.dispatchEvent(Object.assign(
      new Event(type,{bubbles:true,cancelable:true}),{scale,clientX:250,clientY:180}))
    const defaults=[gesture('gesturestart',1),gesture('gesturechange',.75),
      gesture('gesturechange',.5),gesture('gestureend',.5)]
    return {initial,enlarged,final:progress(),defaults}
  },rail.x+rail.width/2)
  assert.equal(scales.initial,'0.0%')
  assert.notEqual(scales.enlarged,scales.initial)
  assert.equal(scales.final,scales.initial)
  assert.deepEqual(scales.defaults,[false,false,false,false])
  console.log('OK  タッチパッドのピンチで画像だけを拡大し、道具バーとページ倍率を維持')
  assert(!await find('.navigation').isVisible())
  // Normal landscape mode with a left cutout and a right back-swipe zone.
  await page.evaluate(()=>{
    const html=document.documentElement
    html.classList.add('android')
    html.style.setProperty('--frame-left','68px')
    html.style.setProperty('--native-right','30px')
  })
  await page.waitForFunction(()=>document.querySelector('nav').offsetWidth===58)
  const handle = await checkRail(16)
  assert.equal((await find('nav').boundingBox()).x+58,844)
  await click('.toggle')
  await page.waitForFunction(()=>document.querySelector('.himotoku > canvas').getBoundingClientRect().right===844)
  assert.deepEqual(await find('.toggle').boundingBox(),handle)
  assert.equal(await find('.toggle').evaluate(el=>el.getBoundingClientRect().right-
    parseFloat(getComputedStyle(el,'::before').right)),844)
  // The painted extension all the way to the edge also reopens the rail.
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:841,y:handle.y+handle.height/2}]})
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await shown('nav')
  await page.evaluate(()=>{
    const html=document.documentElement
    html.classList.remove('android')
    html.style.removeProperty('--frame-left')
    html.style.removeProperty('--native-right')
  })
  await page.waitForFunction(()=>document.querySelector('.himotoku > canvas').clientWidth===802)
  console.log('OK  Android の右端の余白と開閉時の矢印位置')
  await page.keyboard.press('ArrowLeft')
  const progress = await find('output').textContent()
  assert.notEqual(progress,'0.0%')
  const doubleTap=async()=>{
    for(let i=0;i<2;i++){
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:280,y:170}]})
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    }
  }
  await page.evaluate(()=>{
    window.tapFrames=new Set()
    const output=document.querySelector('output')
    new MutationObserver(()=>window.tapFrames.add(output.textContent)).observe(output,{childList:true})
  })
  await doubleTap()
  await page.waitForFunction(()=>!document.querySelector('.tap-zoom'))
  assert.notEqual(await find('output').textContent(),progress)
  assert(await page.evaluate(()=>window.tapFrames.size>1))
  await doubleTap()
  await page.waitForFunction(()=>!document.querySelector('.tap-zoom'))
  assert.equal(await find('output').textContent(),progress)
  await page.emulateMedia({reducedMotion:'reduce'})
  await doubleTap()
  assert.equal(await find('.tap-zoom').count(),0)
  assert.notEqual(await find('output').textContent(),progress)
  await doubleTap()
  await page.emulateMedia({reducedMotion:'no-preference'})
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  console.log('OK  ダブルタップで拡大して絵巻の同じ場所に高さ合わせ')
  await click('.settings')
  assert(!await find('nav').isVisible())
  await pinch(250)
  assert.equal(await page.evaluate(()=>visualViewport.scale),1)
  assert.equal(await find('output').textContent(),progress)
  assert.equal(await find('.reading-options,.mark,.restore,.fit').count(),0)
  assert(await find('.show-progress').isChecked())
  await find('.show-progress').uncheck()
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
  assert(!await find('output').isVisible())
  await click('.settings')
  assert(!await find('.show-progress').isChecked())
  await find('.show-progress').check()
  await click('.back')
  await shown('output')
  console.log('OK  設定の初期値・保存・戻る操作・進行率')

  await click('.fullscreen')
  await shown('.touch-fullscreen.immersive')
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
    for(const selector of ['nav','.toggle','output'])assert(!await find(selector).isVisible())
    await shown('.scrollbar')
    const map=await find('.minimap canvas').boundingBox()
    assert(Math.abs(map.width/map.height-20)<.1,JSON.stringify(map))
    assert(map.x+map.width<=width-Math.max(right,24)+1)
    assert(map.y+map.height<=height-Math.max(bottom,24)+1)
    await page.mouse.click(map.x+map.width*.5,map.y+map.height*.5)
    assert(Math.abs(parseFloat(await find('output').textContent())-50)<1)
  }
  const menu='.fullscreen-menu[open]'
  const touch = (type,touchPoints=[])=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
  await touch('touchStart',[{x:110,y:180}])
  await touch('touchMove',[{x:160,y:180}])
  await page.waitForTimeout(650)
  await touch('touchEnd')
  assert(!await find(menu).isVisible())
  await touch('touchStart',[{x:90,y:180},{x:190,y:180}])
  await page.waitForTimeout(650)
  await touch('touchEnd')
  assert(!await find(menu).isVisible())
  await touch('touchStart',[{x:100,y:180}])
  await shown(menu)
  await touch('touchEnd')
  await click(menu+' [data-action=reset]')
  assert.equal(await find('output').textContent(),'0.0%')
  await page.mouse.click(100,180,{button:'right'})
  await shown(menu)
  await click(menu+' [data-action=fullscreen]')
  await shown('.himotoku:not(.touch-fullscreen) nav')
  await shown('output')
  console.log('OK  全画面の右クリック・長押し・移動とピンチの除外・ミニマップの縦横比とクリック位置')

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
  await page.keyboard.press('e')
  await page.keyboard.press('r')
  await shown('.levelTools')
  await page.keyboard.press('g')
  assert.equal(await find('.grid').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Enter')
  assert(!await find('.levelTools').isVisible())
  await page.keyboard.press('m')
  await shown('.measureTools')
  await page.keyboard.press('Escape')
  assert(!await find('nav .remote').isVisible())
  assert(!await find('.degrees').isVisible())
  assert(!await find('.ratio').isVisible())
  assert(!await find('.measureTools').isVisible())
  const verticalSlider = async selector=>{
    const slider=find(selector)
    await slider.scrollIntoViewIfNeeded()
    const rect=await slider.boundingBox()
    assert(rect.height>2*rect.width)
    const at=async fraction=>{
      await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height*fraction)
      return Number(await slider.inputValue())
    }
    assert(await at(.2)>await at(.8))
  }
  await click('.level')
  await page.keyboard.press('Home')
  const firstPoint=await page.evaluate(()=>{
    const canvas=document.querySelector('main > canvas')
    const ctx=canvas.getContext('2d')
    const stroke=ctx.strokeRect
    const points=[]
    ctx.strokeRect=function(x,y,w,h) {
      if(w===6 && h===6) points.push([x+3,y+3])
      stroke.call(this,x,y,w,h)
    }
    const r=canvas.getBoundingClientRect()
    const point=(x,y)=>canvas.dispatchEvent(new PointerEvent('pointerup',{clientX:r.left+x,clientY:r.top+y,pointerType:'mouse'}))
    point(180,120)
    window.dispatchEvent(new CustomEvent('himotoku-pinch',{detail:[2,r.left+130,r.top+80]}))
    const last=points.at(-1)
    ctx.strokeRect=stroke
    point(300,last[1])
    return [points[0],last]
  })
  assert(Math.abs(firstPoint[1][0]-firstPoint[0][0]-50)<1)
  assert(Math.abs(firstPoint[1][1]-firstPoint[0][1]-40)<1)
  assert.equal(await find('.degrees').inputValue(),'0')
  await page.mouse.click(120,100)
  await page.keyboard.press('Escape')
  assert.equal(await find('.level').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Escape')
  assert(!await find('.degrees').isVisible())
  assert(await find('.crop').isVisible())
  await page.keyboard.press('Home')
  console.log('OK  傾き補正の始点が拡大に追従し、Esc で一点ずつ戻る')
  const rotate = async degrees=>{
    await click('.level')
    const text=await find('.degrees').boundingBox()
    assert(text.height>text.width*2)
    await verticalSlider('.angle')
    await find('.degrees').fill(String(degrees))
    await find('.degrees').blur()
  }
  await rotate(2)
  await click('nav .cut')
  await click('.confirmEdit')
  await click('.editing')
  await rotate(4)
  assert(await find('nav .cut').evaluate(b=>getComputedStyle(b).color!==getComputedStyle(b).backgroundColor))
  assert.deepEqual(await find('nav button:visible').evaluateAll(bs=>bs.map(b=>b.className)),['cut','cancelEdit'])
  await page.keyboard.press('c')
  assert(!await find('.cropTools').isVisible())
  await click('.cancelEdit')
  assert(await find('.crop').isVisible())
  assert.equal(await find('.degrees').inputValue(),'2')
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
  await size(900,520)
  await page.reload()
  await shown('.cover .recent-item img')
  assert.equal(await find('.recent-preview .recent-item').count(),1)
  assert(!await find('.seal').count())
  for (const [w,h] of [[375,812],[844,390],[900,520]]){
    await size(w,h)
    await page.waitForFunction(([w,h])=>{
      const card=document.querySelector('.recent-preview .recent-item')
      const r=card.getBoundingClientRect()
      const title=document.querySelector('.title-block').getBoundingClientRect()
      return innerWidth===w && innerHeight===h && r.x>=0 && r.right<=title.left &&
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.recent-item')===card
    },[w,h])
  }
  await click('.recent-preview .recent-item')
  await shown('.reading')
  await click('nav .open')
  await click('.open-panel .history')
  await click('.recent-list .forget')
  await shown('.empty-history')
  await click('.back-open')
  const selectLocal=page.waitForEvent('filechooser')
  await page.keyboard.press('Control+o')
  const art=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=800;c.height=600
    c.getContext('2d').fillRect(0,0,c.width,c.height)
    return c.toDataURL().split(',')[1]
  })
  await (await selectLocal).setFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(art,'base64')})
  await page.waitForFunction(()=>document.title.includes('test.png'))
  await click('.imageInfo')
  await shown('.image-details[open]')
  assert.equal(await find('.image-details dd').first().evaluate(e=>getComputedStyle(e).writingMode),'horizontal-tb')
  const details = await find('.image-details').textContent()
  assert.match(details,/800 × 600 px/)
  assert.match(details,/test.png/)
  assert.match(details,/バイト/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('i')
  await click('.image-details button')
  assert.equal(await find('.image-details[open]').count(),0)
  console.log('OK  横書きの画像情報とキーボード操作')
  await click('.editing')
  for(const [width,height] of [[375,812],[844,390],[900,520]]){
    await size(width,height)
    await page.waitForFunction(([w,h])=>{
      const panel=document.querySelector('.adjustments-panel').getBoundingClientRect()
      const canvas=document.querySelector('main > canvas').getBoundingClientRect()
      return innerWidth===w&&innerHeight===h&&canvas.width>0&&Math.abs(canvas.right-panel.left)<1
    },[width,height])
  }
  await click('.measure')
  const drawing=await find('main > canvas').first().boundingBox()
  const mark=async()=>{
    for(const x of [.4,.6]) await page.mouse.click(drawing.x+drawing.width*x,drawing.y+drawing.height*.5)
  }
  await mark()
  await click('.useScale')
  await mark()
  assert.match(await find('.lengthResult').textContent(),/1\.00㎝/)
  await click('.cut')
  await click('.crop')
  assert(!await find('.measureTools').isVisible())
  const canvasBox=await find('main > canvas').first().boundingBox()
  const frameRect=async()=>page.evaluate(()=>window.cropFrame)
  await page.evaluate(()=>{
    const ctx=document.querySelector('main > canvas').getContext('2d')
    const stroke=ctx.strokeRect
    ctx.strokeRect=function(x,y,w,h){
      if(this.strokeStyle==='#ac352a' && w>10) window.cropFrame={x,y,w,h}
      stroke.call(this,x,y,w,h)
    }
  })
  const dragFrame=async(x,y,dx,dy)=>{
    await page.mouse.move(canvasBox.x+x,canvasBox.y+y)
    await page.mouse.down()
    await page.mouse.move(canvasBox.x+x+dx,canvasBox.y+y+dy,{steps:3})
    await page.mouse.up()
  }
  await dragFrame(canvasBox.width*.35,canvasBox.height*.35,110,90)
  const initialFrame=await frameRect()
  await dragFrame(initialFrame.x+initialFrame.w,initialFrame.y+initialFrame.h/2,24,0)
  const resizedFrame=await frameRect()
  assert(resizedFrame.w>initialFrame.w+18 && resizedFrame.h===initialFrame.h)
  await page.keyboard.press('Escape')
  assert(await find('.cut').isDisabled())
  await click('.ratio')
  await page.keyboard.press('Escape')
  assert(await find('.ratio').isVisible())
  await click('.ratio')
  await click('.ratio-picker button[value="4:5"]')
  const box=await find('main > canvas').first().boundingBox()
  await page.mouse.move(box.x+box.width*.25,box.y+box.height*.2)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width*.70,box.y+box.height*.8,{steps:5})
  await page.mouse.up()
  await page.evaluate(()=>{
    HTMLAnchorElement.prototype.click=async function(){
      const data=await (await fetch(this.href)).blob()
      const image=await createImageBitmap(data)
      window.exported=[image.width,image.height]
      image.close()
    }
  })
  assert(!await find('.scene').isVisible())
  await page.keyboard.press('Control+s')
  await shown('.saving-panel')
  assert(!await find('.quality').isVisible())
  const selectFormat=async ext=>{
    await click('.format')
    await click('.format-picker button[value="'+ext.toLowerCase()+'"]')
  }
  await click('.format')
  await shown('.format-picker[open]')
  assert.equal(await find('.format-picker button[value]').count(),9)
  assert.equal(await find('.format-picker [aria-pressed=true]').getAttribute('value'),'png')
  assert((await find('.format-picker [value=jp2]').textContent()).includes('可逆・非可逆'))
  await page.keyboard.press('Escape')
  assert.equal(await find('.format').textContent(),'PNG')
  await selectFormat('webp')
  assert.equal(await find('.quality-value').textContent(),'92%')
  await verticalSlider('.quality')
  assert.equal(await find('.quality-value').textContent(),(await find('.quality').inputValue())+'%')
  await selectFormat('jpg')
  assert(await find('.quality').isVisible())
  for(const ext of ['JP2','J2K','JXL','BMP','PNG']){
    await selectFormat(ext)
    assert.equal(await find('.format').textContent(),ext)
    assert(!await find('.quality').isVisible())
  }
  await click('.backEdit')
  assert(await find('.cut').isEnabled())
  assert(!await find('.saveEdit').isVisible())
  await click('.exportSelection')
  assert(!await find('.all').isVisible())
  await click('.scene')
  await page.waitForFunction(()=>!!window.exported)
  const [width,height]=await page.evaluate(()=>window.exported)
  assert(width>0 && width*5===height*4 && height<600)
  await shown('nav .cut')
  await page.keyboard.press('Enter')
  assert(!await find('.cropTools').isVisible())
  assert(await find('.undo').isVisible())
  await click('.cancelEdit')
  console.log('OK  起動履歴の復元・削除、編集領域と選択範囲の原寸書き出し',width,height)
  await click('nav .open')
  const batch=page.waitForEvent('filechooser')
  await click('.local-file')
  // Force the WebKit fallback on the first thumbnail only.
  await page.evaluate(()=>{
    const encode=HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL=function(type,...args){
      if(type==='image/webp'){
        HTMLCanvasElement.prototype.toDataURL=encode
        return encode.call(this,'image/png')
      }
      return encode.call(this,type,...args)
    }
  })
  const galleryFiles=Array.from({length:26},(_,i)=>({name:'gallery-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(art,'base64')}))
  await (await batch).setFiles(galleryFiles)
  for (const [i,file] of galleryFiles.entries()) {
    if(i)await page.keyboard.press('ArrowLeft')
    await page.waitForFunction(name=>{
      const card=document.querySelector('.recent-preview .recent-item')
      return card?.title===name && card.querySelector('img')?.src.startsWith('data:image/webp;')
    },file.name)
  }
  await page.reload()
  await shown('.cover .recent-item:first-child img')
  assert.equal(await find('.recent-preview .recent-item').count(),3)
  await click('.cover .open')
  await click('.history')
  await shown('.older-history')
  assert.equal(await find('.recent-list .recent-item').count(),24)
  await click('.older-history')
  await shown('.newer-history')
  await page.waitForFunction(()=>document.querySelector('.recent-list [title="gallery-0.png"] img')?.naturalWidth>0)
  const thumb=await find('.recent-list [title="gallery-0.png"] img').evaluate(img=>[img.src.slice(0,15),img.naturalWidth,img.naturalHeight,devicePixelRatio])
  assert.equal(thumb[0],'data:image/webp')
  assert(thumb[1]<=Math.ceil(122*thumb[3]) && thumb[2]<=Math.ceil(99*thumb[3]))
  assert(Math.abs(thumb[1]/thumb[2]-4/3)<.03)
  await click('.newer-history')
  await shown('.older-history')
  page.once('dialog',d=>d.accept())
  await click('.clear-history')
  await shown('.empty-history')
  await click('.back-open')
  await click('.close-open')
  console.log('OK  履歴26件・ページ移動・WebP代替エンコード・縦横比・全件削除')
  await testIIIF(page,origin)
  if(dist.has('/app-beta/index.html')){
    await page.goto(origin+'/app-beta/')
    await page.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('/app-beta/sw.js'))
    await page.waitForFunction(async()=> (await caches.keys()).some(key=>key.startsWith('himotoku-beta-')))
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.getRegistration('/app/').then(r=>r.scope)),origin+'/')
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.getRegistration().then(r=>r.scope)),origin+'/app-beta/')
    revision='offline'
    await page.reload()
    await shown('.cover')
    console.log('OK  /app-beta/ の専用キャッシュとオフライン起動')
  }
  revision = 'offline'
  for (const [path,selector] of [['/','.intro'],['/download/','#linux'],['/help','ol a[href="/help/view/"]'],['/help/edit/','article h1'],['/help/view/','article h1'],['/help/join/','article h1'],['/help/archive/','article h1'],['/app','.cover'],['/app/','.cover']]) {
    await page.goto(origin+path)
    await shown(selector)
    const examples = page.locator('main figure.example')
    const count = {'/':3,'/help/edit/':2,'/help/view/':1,'/help/join/':3}[path] ?? 0
    assert.equal(await examples.count(),count)
    for (const figure of await examples.all()) {
      const img = figure.locator('img')
      await img.evaluate(node=>node.decode())
      assert.equal(await figure.locator('a:has(img)').getAttribute('href'),await img.getAttribute('src'))
      const source = await figure.locator('figcaption a').getAttribute('href')
      const file = await img.getAttribute('src')
      assert.equal(source,file.endsWith('/iiif.jpg') ? 'https://dl.ndl.go.jp/pid/2541003/1/1'
        : 'https://colbase.nich.go.jp/collection_items/tnm/'+(file.endsWith('/viewer.jpg')?'A-1530':'A-11871'))
    }
  }
  await page.goto(origin+'/app/?share=oversize')
  await shown('dialog.install-prompt[open]')
  assert.match(await find('dialog.install-prompt[open] p').textContent(),/256 MiB/)
  await click('dialog.install-prompt[open] button')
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
  await click('nav .open')
  // One uncompressed 16-bit grayscale strip, larger than the scanline budget.
  const raw=Buffer.alloc(128+1024*720*2,95)
  raw.fill(0,0,128)
  raw.set([73,73,42,0,8,0,0,0,9])
  for(const [i,[tag,value]] of [[256,1024],[257,720],[258,16],[259,1],[262,1],[273,128],[277,1],[278,720],[279,raw.length-128]].entries()){
    const offset=10+i*12
    raw.writeUInt16LE(tag,offset)
    raw.writeUInt16LE([273,279].includes(tag)?4:3,offset+2)
    raw.writeUInt32LE(1,offset+4)
    raw.writeUInt32LE(value,offset+8)
  }
  const pickGray=page.waitForEvent('filechooser')
  await click('.local-file')
  await (await pickGray).setFiles({name:'gray.TIFF',mimeType:'',buffer:raw})
  await page.waitForFunction(()=>document.title.includes('gray.TIFF'))
  await page.waitForFunction(()=>{
    const c=document.querySelector('canvas')
    return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===95
  })
  await click('nav .open')
  const pickTiff=page.waitForEvent('filechooser')
  await click('.local-file')
  await (await pickTiff).setFiles({name:'green.tif',mimeType:'image/tiff',buffer:readFileSync('tests/fixtures/green.tif')})
  await page.waitForFunction(()=>document.title.includes('green.tif'))
  await page.waitForFunction(()=>{
    const c=document.querySelector('canvas')
    return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===180
  })
  async function pickArchive(name,mimeType,buffer){
    await click('nav .open')
    const picking=page.waitForEvent('filechooser')
    await click('.local-file')
    await (await picking).setFiles({name,mimeType,buffer})
    await page.waitForFunction(name=>document.title.includes(name),name)
    await page.waitForFunction(()=>{
      const c=document.querySelector('canvas')
      return Math.abs(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]-180)<5
    })
  }
  await pickArchive('green.btf','',readFileSync('tests/fixtures/green.btf'))
  await pickArchive('green.JXL','',readFileSync('tests/fixtures/green.jxl'))
  await pickArchive('green.JP2','',readFileSync('tests/fixtures/green.jp2'))
  await page.evaluate(()=>{
    HTMLAnchorElement.prototype.click=async function(){
      const blob=await (await fetch(this.href)).blob()
      window.jp2Result={name:this.download,type:blob.type,bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))}
    }
  })
  for(const [ext,lossless] of [['jp2',true],['j2k',false],['jxl',true],['jxl',false],['bmp',true]]){
    await click('.saving')
    await selectFormat(ext)
    if(ext!=='bmp' && (await find('.jp2Mode').textContent()==='可逆')!==lossless)await click('.jp2Mode')
    assert.equal(await find('.quality').isVisible(),!lossless)
    await page.evaluate(()=>{window.jp2Result=null})
    await click('.all')
    await page.waitForFunction(()=>!!window.jp2Result)
    const data=await page.evaluate(()=>window.jp2Result)
    assert.equal(data.name,'himotoku.'+ext)
    const bytes=Buffer.from(data.bytes)
    const cod=bytes.indexOf(Buffer.from([255,82]))
    if(ext==='jxl')assert.equal(data.type,'image/jxl')
    else if(ext==='bmp')assert.equal(bytes.toString('ascii',0,2),'BM')
    else {
      assert(cod>0)
      assert.equal(bytes[cod+13],Number(lossless))
    }
    await pickArchive('again-'+lossless+'.'+ext,data.type,bytes)
  }
  console.log('OK  オフラインのBigTIFF表示・JP2可逆・J2K非可逆・JXL両方式・BMPの保存と再表示')
  async function promptFor(selector,label) {
    await click(selector)
    await shown('.install-prompt')
    assert.equal(await find('.install-prompt strong').textContent(),label)
    assert.equal(await find('.install-prompt a').getAttribute('href'),'https://himotoku.chakkun1121.com/download/')
    await click('.install-prompt button')
  }
  await promptFor('.combine.pc-only','連結・重なり補正')
  await click('.editing')
  await click('.crop')
  await promptFor('.trim.pc-only','自動余白除去')
  await click('.cancelEdit')
  await click('.cancelEdit')
  await click('.saving')
  await click('.format')
  await promptFor('.format-picker .pc-only[value=tiff]','TIFF 保存')
  await promptFor('.format-picker .pc-only[value=btf]','BigTIFF 保存')
  await click('.format-picker header button')
  await click('.settings')
  await promptFor('.desktop-tools button:first-of-type','コマンドライン')
  await promptFor('.desktop-tools button:last-of-type','ExifTool 連携')
  await click('.options .back')
  console.log('OK  オフラインの LZW TIFF 読み込みとデスクトップ版の案内')
  await testAlignment(page)
  assert.deepEqual(errors,[])
  console.log('OK  オフラインでの共有画像の受け取りとファイル名表示')
}
run().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)})
