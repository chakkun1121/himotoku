import {fillsPhone} from './android-frame.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'

const adb = (...args)=>execFileSync('adb',args,{timeout:15000,maxBuffer:16*1024*1024})
async function wait(check) {
  for (let i=0;i<80;i++) {
    const result = await check()
    if (result) return result
    await delay(500)
  }
  throw Error('Timeout: '+String(check))
}

const app = process.env.HIMOTOKU_TEST_APP || 'com.chakkun1121.himotoku'
assert(['com.chakkun1121.himotoku','com.chakkun1121.himotokubeta'].includes(app))
const port = Number(process.env.HIMOTOKU_TEST_PORT || 9222)
const url = await wait(async()=>{
  try {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    return pages.find(p=>p.type==='page')?.webSocketDebuggerUrl
  } catch { return false }
})
const ws = new WebSocket(url)
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
let id = 0
const evaluate=expression=>command('Runtime.evaluate',{expression,returnByValue:true})
function command(method,params) {
  return new Promise((resolve,reject)=>{
    const timeout = setTimeout(()=>reject(Error(method)),10000)
    ws.onmessage = event=>{
      const message = JSON.parse(event.data)
      if (message.id!==id) return
      clearTimeout(timeout)
      if (message.error || message.result.exceptionDetails) reject(Error(JSON.stringify(message)))
      else resolve(message.result.result?.value)
    }
    ws.send(JSON.stringify({id:++id,method,params}))
  })
}
const shot = name=>writeFileSync('emulator-results/'+name+'.png',adb('exec-out','screencap','-p'))
const desktop = process.env.HIMOTOKU_FORM==='desktop'
async function checkDesktop() {
  const task = await wait(()=>adb('shell','dumpsys','activity','activities').toString()
    .split('\n').find(s=>s.includes('Task{') && s.includes(app) && s.includes('mode=freeform')))
  const taskId=task.match(/#(\d+)/)[1]
  console.log('Googlebook Desktop Preview',task)
  await evaluate('window.__desktopSession=true')
  for (const width of [960,1440]) {
    adb('shell','am','task','resize',taskId,'100','100',String(100+width),'940')
    await wait(()=>evaluate(`Math.abs(innerWidth*devicePixelRatio-${width})<5`))
    await delay(1300)
    const point=await evaluate(`(()=>{
      const el=document.querySelector('.toggle'), r=el.getBoundingClientRect()
      const x=r.x+r.width/2, y=r.y+r.height/2
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))}
    })()`)
    assert(point.hit)
    shot('desktop-'+width)
    for (const hidden of [true,false]) {
      for (const type of ['mousePressed','mouseReleased']) {
        await command('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1})
      }
      await wait(()=>evaluate("document.querySelector('nav').hidden === "+hidden))
    }
  }
  await evaluate("document.querySelector('.cover .open').click()")
  await wait(()=>evaluate("!document.querySelector('.open-panel').hidden"))
  adb('shell','input','keyevent','KEYCODE_ESCAPE')
  await wait(()=>evaluate("document.querySelector('.open-panel').hidden"))
  assert.equal(await evaluate('window.__desktopSession'),true)
  console.log('PASS: Googlebook Desktop Preview resize, mouse, keyboard and WebView continuity')
}
async function clearSystemPrompts() {
  // Some system images show the tutorial despite the secure setting.
  for (let attempt=0; attempt<3; attempt++) {
    const path='/sdcard/himotoku-ui.xml'
    adb('shell','rm','-f',path)
    try {
      adb('shell','uiautomator','dump',path)
    } catch (error) {
      // API 37 can kill the dumper during shutdown after it wrote the XML.
      if (error.status!==137 || !error.stdout?.toString().includes('dumped to: '+path)) throw error
    }
    const ui = adb('exec-out','cat','/sdcard/himotoku-ui.xml').toString()
    if(!ui.trimEnd().endsWith('</hierarchy>') && attempt<2){
      await delay(1200)
      continue
    }
    assert.ok(ui.trimEnd().endsWith('</hierarchy>'),'Incomplete Android UI dump')
    // A first-boot launcher or System UI ANR may cover the app on slow runners.
    // Never dismiss a failure dialog for the application under test.
    const systemPrompt=/text="(?:Pixel Launcher|Quickstep|System UI) isn[^"]*responding"/i.test(ui)
    const prompt = systemPrompt
      ? ui.match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
      : ui.match(/text="Got it"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
    if (!prompt) break
    console.log(systemPrompt?'Waiting for Android system process':'Dismissing immersive tutorial')
    const [,left,top,right,bottom] = prompt.map(Number)
    adb('shell','input','tap',String(Math.floor((left+right)/2)),String(Math.floor((top+bottom)/2)))
    await delay(800)
  }
}
async function checkScanCache(){
  // A solid scan takes little transfer space but exceeds Android's RAM budget.
  const {deflateSync,crc32}=await import('node:zlib')
  const chunk=(type,data)=>{
    const out=Buffer.alloc(12+data.length)
    out.writeUInt32BE(data.length)
    out.write(type,4)
    data.copy(out,8)
    out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4)
    return out
  }
  const name='cache-'+Date.now()+'.png'
  const header=Buffer.alloc(13)
  header.writeUInt32BE(8192)
  header.writeUInt32BE(3072,4)
  header[8]=8
  header[9]=2
  writeFileSync(name,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.alloc((8192*3+1)*3072))),chunk('IEND',Buffer.alloc(0))]))
  const saved=()=>adb('shell','run-as',app,'ls','cache/decoded-v1').toString().split(/\s+/).filter(s=>s.endsWith('.scan'))
  const before=saved()
  const base='content://media/external/file'
  adb('push',name,'/sdcard/Download/'+name)
  const id=await wait(()=>adb('shell','content','query','--uri',base,'--projection','_id','--where',`"_display_name='${name}'"`).toString().match(/_id=(\d+)/)?.[1])
  try{
    await evaluate("document.querySelector('.install-prompt')?.close()")
    adb('shell','am','start','-a','android.intent.action.VIEW','-t','image/png','-d',base+'/'+id,'--grant-read-uri-permission','-p',app)
    await wait(()=>evaluate(`document.title.includes('${name}')`))
    const entry=await wait(()=>saved().find(key=>!before.includes(key)))
    const hasTiles=()=>command('Runtime.evaluate',{returnByValue:true,awaitPromise:true,expression:`new Promise(resolve=>{
      const request=indexedDB.open('himotoku-recent')
      request.onsuccess=()=>{
        const db=request.result
        const count=db.transaction('tiles').objectStore('tiles').count('${entry.slice(0,-5)}')
        count.onsuccess=()=>resolve(count.result===1)
        db.close()
      }
    })`})
    await wait(hasTiles)
    await evaluate("document.querySelector('.settings').click(); document.querySelector('.clear-cache').click()")
    await wait(()=>evaluate("document.querySelector('.cache-status').textContent.startsWith('消去しました')"))
    assert(!saved().includes(entry))
    assert(!await hasTiles())
    await evaluate("document.querySelector('.options .back').click()")
    await evaluate("document.querySelector('.history').click()")
    await wait(()=>evaluate(`!!document.querySelector('.recent-list [title="${name}"]')`))
    await evaluate(`document.querySelector('.recent-list [title="${name}"]').parentElement.querySelector('.forget').click()`)
    await wait(()=>!saved().includes(entry))
    console.log('PASS: Android PNG scan and preview cleared together, history retained')
  } finally {adb('shell','content','delete','--uri',base+'/'+id)}
}

async function test() {
  await clearSystemPrompts()
  await wait(()=>evaluate("!!window.imagePicker && !!document.querySelector('.toggle')"))
  if (!desktop) await wait(()=>evaluate("innerWidth>innerHeight"))
  await delay(1200)
  const label=await evaluate("document.querySelector('main > .build-label').textContent")
  console.log('Launch:',app,label)
  if (app.endsWith('beta')) assert.match(label,/ベータ版 v[0-9.]+~beta[.][0-9]+ · [0-9a-f]{7}$/)
  await clearSystemPrompts()
  shot('windowed')
  if (app.endsWith('beta') || label.startsWith('開発版')) {
    await evaluate("document.querySelector('.cover .open').click()")
    await wait(()=>evaluate("!document.querySelector('.open-panel').hidden"))
    const layout=await evaluate(`(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect()
      const panel=box('.open-panel'), rail=box('nav'), root=box('main')
      return {gap:root.right-rail.right, center:panel.left+panel.width/2-(root.left+rail.left)/2}
    })()`)
    assert(Math.abs(layout.gap)<1 && Math.abs(layout.center)<1,JSON.stringify(layout))
    await delay(1200)
    shot('open')
    await evaluate("document.querySelector('.close-open').click()")
  }
  if (desktop) return checkDesktop()
  await evaluate("document.querySelector('.fullscreen').click()")
  await wait(()=>evaluate("!!document.querySelector('.touch-fullscreen .collapsed')"))
  await delay(1600)
  await clearSystemPrompts()
  const bounds = ()=>evaluate(`(()=>{
    const button = document.querySelector('.toggle').getBoundingClientRect()
    const rail = document.querySelector('nav').getBoundingClientRect()
    const x = button.x+button.width/2, y = button.y+button.height/2
    return {x,y,w:innerWidth,h:innerHeight,scale:devicePixelRatio,railX:rail.x,buttonX:button.x,
      hit:!!document.elementFromPoint(x,y)?.closest('.toggle')}
  })()`)
  assert(await evaluate("!document.querySelector('.toggle').offsetWidth && !document.querySelector('output').offsetWidth"))
  // The emulator retains its history between tests. Three cards can cover
  // a fixed coordinate, and long-pressing a button is not a viewer gesture.
  const touch=await evaluate(`(()=>{
    for(const vertical of [.16,.45,.8])for(const fraction of [.2,.8,.12,.88,.5]){
      const x=innerWidth*fraction,y=innerHeight*vertical
      const target=document.elementFromPoint(x,y)
      if(target?.matches('main,main > canvas') || (target?.closest('.cover') && !target.closest('button,a')))return [Math.round(x*devicePixelRatio),Math.round(y*devicePixelRatio)]
    }
  })()`)
  assert.ok(touch,'No exposed viewer surface for the long press')
  const [x,y]=touch.map(String)
  adb('shell','input','swipe',x,y,x,y,'850')
  await wait(()=>evaluate("!!document.querySelector('.fullscreen-menu[open] [data-action=fullscreen]')"))
  shot('menu')
  await evaluate("document.querySelector('.fullscreen-menu [data-action=dismiss]').click()")
  console.log('PASS: Android fullscreen long press menu')
  // Exercise a real WindowManager resize, not just a CSS viewport override.
  const viewport=()=>evaluate(`(()=>{
    const root=document.querySelector('main').getBoundingClientRect()
    const body=getComputedStyle(document.body)
    return {width:innerWidth,height:innerHeight,scale:devicePixelRatio,
      w:root.width+parseFloat(body.left)+parseFloat(body.right),
      h:root.height+parseFloat(body.top)+parseFloat(body.bottom)}
  })()`)
  const original=await viewport()
  async function checkSize(name, floating=false) {
    const frame=await viewport()
    console.log(name,frame)
    assert(Math.abs(frame.width-frame.w)<=1 && Math.abs(frame.height-frame.h)<=1)
    if(await evaluate("document.querySelector('main').classList.contains('immersive')"))
      assert(await evaluate("!document.querySelector('.toggle').offsetWidth"))
    else assert((await bounds()).hit)
    // SurfaceFlinger may still serve the previous display frame after wm size.
    // Poll for the matching frame, keeping the real pixel-size assertions.
    const tolerance=Math.ceil(frame.scale)+1
    const start=Date.now()
    const screen=await wait(()=>{
      const png=adb('exec-out','screencap','-p')
      const width=png.readUInt32BE(16), height=png.readUInt32BE(20)
      const w=frame.width*frame.scale,h=frame.height*frame.scale
      if (floating) return w<width && h<=height+tolerance && png
      if (Math.abs(w-width)>tolerance || Math.abs(h-height)>tolerance) return false
      if (!fillsPhone(png)) {
        writeFileSync('emulator-results/'+name+'-pending.png',png)
        return false
      }
      console.log(name,'paper fills display after',Date.now()-start,'ms')
      return png
    })
    writeFileSync('emulator-results/'+name+'.png',screen)
  }
  try {
    adb('shell','wm','size','900x1800')
    await wait(async()=>Math.abs((await viewport()).width-original.width)>20)
    await delay(1000)
    await checkSize('resized')
  } finally {
    adb('shell','wm','size','reset')
  }
  await wait(async()=>Math.abs((await viewport()).width-original.width)<=1)
  await delay(1000)
  await checkSize('restored')
  await clearSystemPrompts()
  adb('shell','input','keyevent','4')
  await wait(()=>evaluate("!document.querySelector('.touch-fullscreen') && document.querySelector('nav')?.hidden===false"))
  // Keep the same live WebView while entering a freeform desktop window.
  adb('shell','wm','fixed-to-user-rotation','enabled')
  const landscape=()=>adb('shell','wm','user-rotation','lock','1')
  landscape()
  const component=app+'/.MainActivity'
  const launch=mode=>console.log(adb('shell','am','start','-W','--windowingMode',mode,
    '--activity-single-top','-n',component).toString())
  await evaluate('window.__desktopSession = true')
  launch('5')
  landscape()
  await delay(1800)
  const task=await wait(()=>adb('shell','dumpsys','activity','activities').toString().split('\n')
    .find(line=>line.includes('Task{') && line.includes(app) && line.includes('mode=freeform')))
  console.log('desktop task',task)
  assert(task,'the test activity must be in a freeform task')
  const taskId=task.match(/#(\d+)/)[1]
  for (const width of [1200,1680]) {
    adb('shell','am','task','resize',taskId,'120','100',String(120+width),'950')
    await wait(async()=>{
      const frame=await viewport()
      return Math.abs(frame.width*frame.scale-width)<=4
    })
    await delay(1000)
    await checkSize('desktop-'+width,true)
  }
  // The API 37 phone image can show a freeform task without caption buttons.
  // Maximize through WindowManager and verify the actual rendered surface.
  launch('1')
  await wait(async()=>Math.abs((await viewport()).width-original.width)<=1)
  await delay(1200)
  await checkSize('phone')
  // Repeat without a manual task resize to catch a stale freeform crop.
  launch('5')
  landscape()
  await wait(async()=> (await viewport()).width < original.width-20)
  await delay(1200)
  await checkSize('desktop-again',true)
  launch('1')
  await wait(async()=>Math.abs((await viewport()).width-original.width)<=1)
  await delay(1200)
  await checkSize('forced-phone')
  assert.equal(await evaluate('window.__desktopSession'),true)
  const button=await bounds()
  adb('shell','input','tap',String(Math.round(button.x*button.scale)),String(Math.round(button.y*button.scale)))
  await wait(()=>evaluate("document.querySelector('nav').hidden"))
  console.log('PASS: Android desktop maximize, forced restore, WebView continuity and touch')
  if(await evaluate("!!document.querySelector('.desktop-tools')")){
    if(process.env.HIMOTOKU_TEST_JP2)for(const ext of ['jp2','jxl']){
      const name='himotoku-'+Date.now()+'.'+ext
      adb('push',fileURLToPath(new URL('./fixtures/large-green.'+ext,import.meta.url)),'/sdcard/Download/'+name)
      const base='content://media/external/file'
      const id=await wait(()=>adb('shell','content','query','--uri',base,'--projection','_id','--where',`"_display_name='${name}'"`).toString().match(/_id=(\d+)/)?.[1])
      try{
        adb('shell','am','start','-a','android.intent.action.VIEW','-t','image/'+ext,'-d',base+'/'+id,'--grant-read-uri-permission','-p',app)
        await wait(()=>evaluate(`document.title.includes('${name}')`))
        await wait(()=>evaluate(`(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===180})()`))
        console.log('PASS: Android ' + ext + ' intent and decoded pixels')
      } finally {adb('shell','content','delete','--uri',base+'/'+id)}
    }
    const name='himotoku-'+Date.now()+'.tif'
    const path='/sdcard/Download/'+name
    adb('push',fileURLToPath(new URL('./fixtures/green.tif',import.meta.url)),path)
    const base='content://media/external/file'
    const id=await wait(()=>adb('shell','content','query','--uri',base,'--projection','_id','--where',`"_display_name='${name}'"`).toString().match(/_id=(\d+)/)?.[1])
    try {
      adb('shell','am','start','-a','android.intent.action.VIEW','-t','image/tiff','-d',base+'/'+id,'--grant-read-uri-permission','-p',app)
      await wait(()=>evaluate(`document.title.includes('${name}')`))
      await wait(()=>evaluate(`(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===180})()`))
      if(await evaluate("!!document.querySelector('dialog.printing-panel')")){
        await evaluate("document.querySelector('nav .printing').click()")
        const panel="document.querySelector('.printing-panel > div').shadowRoot"
        await wait(()=>evaluate(`!!${panel}?.querySelector('.frame canvas')`))
        await evaluate(`${panel}.querySelector('.tabs button:last-child').click()`)
        await wait(()=>evaluate(`!!${panel}.querySelector('[name=wsMemo]:checked')`))
        assert(await evaluate(`(()=>{
          const b=${panel}.querySelector('.pdf'),r=b.getBoundingClientRect()
          return getComputedStyle(b).writingMode==='vertical-rl'&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1
        })()`))
        shot('worksheet')
        adb('shell','input','keyevent','4')
        await wait(()=>evaluate("!document.querySelector('dialog.printing-panel').open"))
        console.log('PASS: vertical worksheet preview, PDF button and Android back')
      }
      if(process.env.HIMOTOKU_TEST_CACHE){
        const centre=await evaluate(`(()=>{
          const c=document.querySelector('canvas'),r=c.getBoundingClientRect()
          return {x:r.x+r.width/2,y:r.y+r.height/2}
        })()`)
        const alpha=()=>evaluate(`(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(c.width/2,8,1,1).data[3]})()`)
        assert.equal(await alpha(),0)
        for(const expected of [255,0]){
          for(let i=0;i<2;i++){
            await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[centre]})
            await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
          }
          await wait(async()=>await alpha()===expected && await evaluate("!document.querySelector('.tap-zoom')"))
        }
        console.log('PASS: Android double tap zoom and fit')
      }
      if(await evaluate("!!document.querySelector('.vertical-control')")){
        await evaluate(`(()=>{
          const q=s=>document.querySelector(s)
          if(q('nav').hidden) q('.toggle').click()
          q('.editing').click()
          q('.level').click()
          q('.angle').scrollIntoView({block:'center'})
        })()`)
        await delay(550)
        const slider=await evaluate(`(()=>{
          const a=document.querySelector('.angle').getBoundingClientRect()
          const d=document.querySelector('.degrees').getBoundingClientRect()
          return {x:a.x+a.width/2,y:a.y,h:a.height,w:a.width,dh:d.height,dw:d.width,scale:devicePixelRatio}
        })()`)
        assert(slider.h>slider.w*2 && slider.dh>slider.dw*2)
        const tapAngle=async fraction=>{
          adb('shell','input','tap',String(Math.round(slider.x*slider.scale)),String(Math.round((slider.y+slider.h*fraction)*slider.scale)))
          await delay(450)
          return evaluate("Number(document.querySelector('.degrees').value)")
        }
        assert(await tapAngle(.2)>0)
        assert(await tapAngle(.8)<0)
        shot('editor-level')
        if(await evaluate("!!document.querySelector('nav .cut')")){
          const confirm=await evaluate(`(()=>{
            const b=document.querySelector('nav .cut')
            const r=b.getBoundingClientRect()
            return {x:r.x+r.width/2,y:r.y+r.height/2,s:devicePixelRatio,visible:!!r.height&&!b.disabled&&getComputedStyle(b).color!==getComputedStyle(b).backgroundColor}
          })()`)
          assert(confirm.visible)
          adb('shell','input','tap',String(Math.round(confirm.x*confirm.s)),String(Math.round(confirm.y*confirm.s)))
          await wait(()=>evaluate("document.querySelector('.levelTools').hidden && !!document.querySelector('.edit-mode')"))
          console.log('PASS: confirm angle from the right rail without leaving edit mode')
        }
        if(await evaluate("!!document.querySelector('.ratio-picker')")){
          await evaluate("document.querySelector('.crop').click(); document.querySelector('.ratio').click()")
          const choice=await evaluate(`(()=>{
            const item=document.querySelector('.ratio-picker[open] button[value="4:5"] span')
            const r=item.getBoundingClientRect()
            return {x:r.x+r.width/2,y:r.y+r.height/2,h:r.height,w:r.width,scale:devicePixelRatio}
          })()`)
          assert(choice.h>choice.w)
          await delay(550) // Let the system compositor present the newly opened dialog.
          shot('editor-ratio')
          adb('shell','input','tap',String(Math.round(choice.x*choice.scale)),String(Math.round(choice.y*choice.scale)))
          await wait(()=>evaluate("document.querySelector('.ratio').value==='4:5' && !document.querySelector('.ratio-picker').open"))
          console.log('PASS: vertical crop ratio dialog and touch selection')
        }
        assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('nav button')).filter(b=>b.offsetHeight).map(b=>b.className)"),['cut','cancelEdit'])
        await evaluate("document.querySelector('.cancelEdit').click()")
        assert(await evaluate("!!document.querySelector('.edit-mode .crop').offsetHeight"))
        await evaluate("document.querySelector('.cancelEdit').click()")
        console.log('PASS: vertical text input and touch control of the angle slider')
      }
      await evaluate("document.querySelector('.combine').click()")
      assert(await evaluate("!!document.querySelector('.install-prompt[open]')"))
      console.log('PASS: Android TIFF intent, LZW pixels and desktop install prompt')
    } finally {adb('shell','content','delete','--uri',base+'/'+id)}
  }
}
try {
  await test()
  if(!desktop && process.env.HIMOTOKU_TEST_CACHE)await checkScanCache()
} finally {
  ws.close()
}
