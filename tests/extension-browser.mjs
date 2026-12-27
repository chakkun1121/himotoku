// Run with Chrome for Testing. Both test origins and the viewer are intercepted locally.
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {unzipSync} from 'fflate'
import {buildExtension} from '../scripts/extension.mjs'

const root=await mkdtemp(join(tmpdir(),'himotoku-extension-'))
const version='1.2.0-beta.17'
const zip=buildExtension(version)
for(const [file,bytes] of Object.entries(unzipSync(zip.bytes))) await writeFile(join(root,file),bytes)
const test=await chromium.launchPersistentContext('',{
  headless:false, executablePath:process.env.CHROME_FOR_TESTING,
  args:['--password-store=basic','--disable-extensions-except='+root,'--load-extension='+root]
})
try {
  const page=test.pages()[0]
  const viewer='https://himotoku.chakkun1121.com/app-beta/?iiif='
  const data={'@context':'https://iiif.io/api/presentation/3/context.json',type:'Manifest',
    id:'https://museum.example/objects/42',items:[]}
  const source='https://museum.example/item?no=42&lang=ja'
  let contentType,body
  const forwarded=[]
  await test.route('**/*',route=>{
    const url=route.request().url()
    if (url.startsWith(viewer)) {
      forwarded.push(url)
      return route.fulfill({contentType:'text/html',body:'viewer'})
    }
    return route.fulfill({contentType, body})
  })
  for(const [url,type,json,shouldOpen] of [
    [source,'application/json',data,true],
    ['http://library.example/record.json','application/ld+json',data,true],
    ['https://library.example/item/3','text/plain',data,true],
    [source+'#raw','application/json',data,false],
    [source,'application/json',{type:'Manifest',items:[]},false],
    [source,'application/json',{...data,type:'Collection'},false],
    [source,'text/html',data,false]
  ]) {
    contentType=type
    body=JSON.stringify(json)
    const before=forwarded.length
    await page.goto(url,{waitUntil:'commit'})
    if (shouldOpen) {
      await page.waitForURL(viewer+encodeURIComponent(url),{timeout:4000})
      assert.deepEqual(forwarded.slice(before),[viewer+encodeURIComponent(url)])
    } else {
      await page.waitForLoadState('load')
      assert.equal(page.url(),url)
      assert.equal(await page.locator('body').textContent(),body)
      assert.equal(forwarded.length,before)
    }
    console.log('OK',type,url,shouldOpen?'→ viewer':'→ original')
    await page.goto('about:blank')
  }
} finally {
  await test.close()
  await rm(root,{recursive:true,force:true})
}
