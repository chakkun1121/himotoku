import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'

const adb = (...args)=>execFileSync('adb',args,{timeout:15000})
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
  adb('shell','uiautomator','dump','/sdcard/himotoku-ui.xml')
  const ui = adb('exec-out','cat','/sdcard/himotoku-ui.xml').toString()
  const prompt = ui.match(/text="Got it"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
  if (prompt) {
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
  async function checkSize(name) {
    const frame=await viewport()
    console.log(name,frame)
    assert(Math.abs(frame.width-frame.w)<=1 && Math.abs(frame.height-frame.h)<=1)
    assert((await bounds()).hit)
    const screen=adb('exec-out','screencap','-p')
    writeFileSync('emulator-results/'+name+'.png',screen)
    // The fullscreen WebView must cover the actual display, not only its
    // own (possibly stale) CSS viewport. Allow for rounding to whole dp.
    const tolerance=Math.ceil(frame.scale)+1
    assert(Math.abs(frame.width*frame.scale-screen.readUInt32BE(16))<=tolerance)
    assert(Math.abs(frame.height*frame.scale-screen.readUInt32BE(20))<=tolerance)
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
  console.log('PASS: Android landscape, fullscreen, native taps and Back')
} finally {
  ws.close()
}
