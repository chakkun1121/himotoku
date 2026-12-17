import {fillsPhone} from './android-frame.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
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

const url = await wait(async()=>{
  try {
    const pages = await (await fetch('http://127.0.0.1:9222/json/list')).json()
    return pages.find(p=>p.type==='page')?.webSocketDebuggerUrl
  } catch { return false }
})
const ws = new WebSocket(url)
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
let id = 0
function evaluate(expression) {
  return new Promise((resolve,reject)=>{
    const timeout = setTimeout(()=>reject(Error(expression)),10000)
    ws.onmessage = event=>{
      const message = JSON.parse(event.data)
      if (message.id!==id) return
      clearTimeout(timeout)
      if (message.error || message.result.exceptionDetails) reject(Error(JSON.stringify(message)))
      else resolve(message.result.result.value)
    }
    ws.send(JSON.stringify({id:++id,method:'Runtime.evaluate',params:{expression,returnByValue:true}}))
  })
}
const shot = name=>writeFileSync('emulator-results/'+name+'.png',adb('exec-out','screencap','-p'))
try {
  await wait(()=>evaluate("innerWidth>innerHeight && !!window.imagePicker && !!document.querySelector('.toggle')"))
  await delay(1200)
  shot('windowed')
  await evaluate("document.querySelector('.fullscreen').click()")
  await wait(()=>evaluate("!!document.querySelector('.touch-fullscreen .collapsed')"))
  await delay(1600)
  // Some system images show the tutorial despite the secure setting.
  for (let attempt=0; attempt<3; attempt++) {
    adb('shell','uiautomator','dump','/sdcard/himotoku-ui.xml')
    const ui = adb('exec-out','cat','/sdcard/himotoku-ui.xml').toString()
    // A first-boot launcher or System UI ANR may cover the app on slow runners.
    // Never dismiss a failure dialog for the application under test.
    const systemPrompt=/text="(?:Pixel Launcher|System UI) isn[^"]*responding"/i.test(ui)
    const prompt = systemPrompt
      ? ui.match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
      : ui.match(/text="Got it"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
    if (!prompt) break
    console.log(systemPrompt?'Waiting for Android system process':'Dismissing immersive tutorial')
    const [,left,top,right,bottom] = prompt.map(Number)
    adb('shell','input','tap',String(Math.floor((left+right)/2)),String(Math.floor((top+bottom)/2)))
    await delay(800)
  }
  const bounds = ()=>evaluate(`(()=>{
    const button = document.querySelector('.toggle').getBoundingClientRect()
    const rail = document.querySelector('nav').getBoundingClientRect()
    const x = button.x+button.width/2, y = button.y+button.height/2
    return {x,y,w:innerWidth,h:innerHeight,scale:devicePixelRatio,railX:rail.x,buttonX:button.x,
      hit:!!document.elementFromPoint(x,y)?.closest('.toggle')}
  })()`)
  for (const open of [false,true]) {
    const rect = await bounds()
    console.log({open,...rect})
    assert(rect.hit && rect.w-rect.x>=24 && rect.h-rect.y>=24)
    if (open) assert.equal(rect.railX,rect.buttonX)
    shot(open?'expanded':'collapsed')
    adb('shell','input','tap',String(Math.round(rect.x*rect.scale)),String(Math.round(rect.y*rect.scale)))
    await wait(()=>evaluate("document.querySelector('nav').hidden === "+open))
    await delay(500)
    const next=await bounds()
    assert.equal(rect.x,next.x)
    assert.equal(rect.y,next.y)
  }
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
    assert((await bounds()).hit)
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
  adb('shell','input','keyevent','4')
  await wait(()=>evaluate("!document.querySelector('.touch-fullscreen') && document.querySelector('nav')?.hidden===false"))
  // Keep the same live WebView while entering a freeform desktop window.
  adb('shell','wm','user-rotation','lock','1')
  const component='com.chakkun1121.himotoku/.MainActivity'
  const launch=mode=>console.log(adb('shell','am','start','-W','--windowingMode',mode,
    '--activity-single-top','-n',component).toString())
  await evaluate('window.__desktopSession = true')
  launch('5')
  await delay(1800)
  const task=await wait(()=>adb('shell','dumpsys','activity','activities').toString().split('\n')
    .find(line=>line.includes('Task{') && line.includes('com.chakkun1121.himotoku') && line.includes('mode=freeform')))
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
  // Use the Android 15 window decoration. 'am start --windowingMode 1'
  // changes the logical bounds without always updating the shell's crop.
  const scale=(await viewport()).scale
  adb('shell','input','tap',String(Math.round(120+1680-63*scale)),String(Math.round(100+21*scale)))
  await wait(async()=>Math.abs((await viewport()).width-original.width)<=1)
  await delay(1200)
  await checkSize('phone')
  // Repeat through the platform path that leaves a stale freeform crop.
  launch('5')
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
} finally {
  ws.close()
}
