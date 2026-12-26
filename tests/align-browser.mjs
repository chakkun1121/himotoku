import {testFastPan} from "./pan-browser.mjs"
import { testCache } from './cache-browser.mjs'
import { createServer } from 'vite'
import { mountDesktop } from './align/desktop.mjs'
import { testGallery } from './align/gallery.mjs'
import { testCombine } from './align/combine.mjs'
import { testSeams } from './align/seams.mjs'
import { testCrop } from './align/crop.mjs'
import { testSeamPositions } from './align/seam-positions.mjs'
import { testThumbnails } from './align/thumbnails.mjs'
import { testTileDrawing } from './align/tile-drawing.mjs'
import { testTileBudget } from './align/tile-budget.mjs'
import { testTileMotion } from './align/tile-motion.mjs'

// Exercise the desktop-only controls in Chrome without a native file dialog.
export async function testAlignment(page) {
  const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,hmr:false}})
  await server.listen()
  try {
    const url=server.resolvedUrls.local[0]
    await page.route(url,route=>route.fulfill({contentType:'text/html',body:'<main></main>'}))
    await testCache(page,url)
    await testFastPan(page,url)
    await page.goto(url)
    await mountDesktop(page)
    const click=selector=>page.locator(selector).click()
    // Run the desktop workflow in sequence on the same mounted gallery.
    await testGallery(page, click)
    await testCombine(page, click)
    await testSeams(page, click)
    await testCrop(page, click)
    await testSeamPositions(page)
    await testThumbnails(page)
    await testTileDrawing(page)
    await testTileBudget(page)
    await testTileMotion(page)
    console.log('OK  重なり補正の確認・進捗・中止と連結18枚のミニマップ')
  } finally {
    await server.close()
  }
}
