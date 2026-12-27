import {build} from 'vite'
import assert from 'node:assert/strict'

export async function testPreferences(page,origin){
  const [bundle]=await build({configFile:false,logLevel:'silent',build:{
    lib:{entry:'packages/ui/preferences.ts',formats:['iife'],name:'Prefs'},write:false
  }})
  await page.goto(origin+'/updates-test')
  await page.addScriptTag({content:bundle.output[0].code})
  const result=await page.evaluate(async()=>{
    localStorage.clear()
    localStorage.setItem('himotoku:minimap','1')
    localStorage.setItem('himotoku.print.correction','101')
    localStorage.setItem('updates:beta','off')
    localStorage.setItem('updates:stable','on')
    const {loadPreferences,preferences}=window.Prefs
    await loadPreferences('beta',async()=>{throw Error('unavailable')}).catch(()=>{})
    const retained=localStorage.getItem('himotoku:minimap')
    const calls=[]
    await loadPreferences('beta',async(values,migrate)=>{
      calls.push([values,migrate])
      return {...values,'himotoku:minimap':'0'}
    })
    const initial=preferences.getItem('himotoku:minimap')
    preferences.setItem('himotoku:minimap','1')
    preferences.setItem('himotoku:minimap','0')
    await new Promise(resolve=>setTimeout(resolve,0))
    return {retained,initial,check:preferences.getItem('updates:stable'),remaining:Object.keys(localStorage),calls}
  })
  assert.deepEqual(result,{
    retained:'1',initial:'0',check:'off',remaining:['updates:stable'],
    calls:[
      [{'himotoku:minimap':'1','himotoku.print.correction':'101','check-for-updates':'off'},true],
      [{'himotoku:minimap':'1'},false],[{'himotoku:minimap':'0'},false]
    ]
  })
  console.log('OK  旧設定の安全な移行・既存設定の優先・連続書き込み')
}
