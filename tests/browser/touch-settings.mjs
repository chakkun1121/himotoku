import assert from 'node:assert/strict'

export async function testTouchSettings({page,session,click,shown,find,checkRail,pinch}, origin, open) {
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
}
