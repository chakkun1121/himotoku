import { testStartup } from "./browser/startup.mjs"
import { testLauncher } from './launcher-browser.mjs'
import { testUpdates } from './updates-browser.mjs'
import { testAlignment } from './align-browser.mjs'
import { testIIIF } from './iiif-browser.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { server } from './browser/server.mjs'
import { viewerControls, scrollFixture } from './browser/controls.mjs'
import { testDownloads } from './browser/downloads.mjs'
import { testOpening } from './browser/opening.mjs'
import { testLaptopPrint } from './browser/laptop-print.mjs'
import { testPinch } from './browser/pinch.mjs'
import { testTouchSettings } from './browser/touch-settings.mjs'
import { testFullscreen } from './browser/fullscreen.mjs'
import { testLevel } from './browser/level.mjs'
import { testWorkerUpdate, testOffline } from './browser/service-worker.mjs'
import { testMetadata } from './browser/metadata.mjs'
import { testExport } from './browser/export.mjs'
import { testCrop } from './browser/crop.mjs'
import { testGallery } from './browser/gallery.mjs'
import { testArchiveFiles } from './browser/archive-files.mjs'
import { testInstallPrompts } from './browser/install-prompts.mjs'

async function run() {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin = 'http://127.0.0.1:'+server.address().port
  const browser = process.env.HIMOTOKU_CDP_URL
    ? await chromium.connectOverCDP(process.env.HIMOTOKU_CDP_URL)
    : await chromium.launch({channel:'chrome', headless:false, args:['--password-store=basic']})
  await testStartup(browser,origin)
  await testUpdates(browser,origin)
  const context = browser.contexts()[0] ?? await browser.newContext()
  await testLauncher(context,origin)
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  const controls = viewerControls(page,session)
  const {size}=controls
  await session.send('Emulation.setTouchEmulationEnabled',{enabled:true})
  await size(844,390)
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))

  await testDownloads(controls,origin)
  await testOpening(controls,origin)
  const {file,open}=await scrollFixture(controls)
  await testLaptopPrint(controls,open)
  await testPinch(controls)
  await testTouchSettings(controls,origin,open)
  await testFullscreen(controls)
  await testLevel(controls)
  await testWorkerUpdate(controls)
  const art=await testMetadata(controls)
  await testCrop(controls)
  await testExport(controls)
  await testGallery(controls,art)
  await testIIIF(page,origin)
  await testOffline(controls,origin,open)
  await testArchiveFiles(controls,origin,file)
  await testInstallPrompts(controls)
  await testAlignment(page)
  assert.deepEqual(errors,[])
  console.log('OK  オフラインでの共有画像の受け取りとファイル名表示')
}
run().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)})
