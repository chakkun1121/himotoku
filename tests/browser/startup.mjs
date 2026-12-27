import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const step = readFileSync(new URL('../startup-menu.js', import.meta.url), 'utf8')
const androidUA = JSON.parse(readFileSync('src-tauri/tauri.android.conf.json')).app.windows[0].userAgent

// Exercise the same startup probe before and after the viewer module arrives.
// The Android case covers the JS adapter, not the OS picker or APK.
export async function testStartup(browser, origin) {
  for (const android of [false, true]) {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      ...(android && { userAgent: androidUA, hasTouch: true, viewport: { width: 844, height: 390 } }),
    })
    try {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      if (android)
        await page.addInitScript(() => {
          window.isTauri = true
          window.__TAURI_INTERNALS__ = { invoke: async () => 0 }
        })
      const gate = Promise.withResolvers()
      await page.route('**/assets/index-*.js', async (route) => {
        await gate.promise
        await route.continue()
      })
      await page.goto(origin + '/app-beta/', { waitUntil: 'commit' })
      try {
        await page.waitForSelector('main', { state: 'attached', timeout: 5000 })
        assert.equal(await page.evaluate(step), 'waiting for viewer')
      } finally {
        gate.resolve()
      }
      await page.waitForFunction('(' + step + ') === "ok"', null, { polling: 100, timeout: 15000 })
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('android')), android)
      if (android) {
        const ready = await page.evaluate(() => {
          const { port1, port2 } = new MessageChannel()
          window.dispatchEvent(new MessageEvent('message', { data: 'file-picker', ports: [port1] }))
          port2.close()
          return window.fileLaunchReady && window.imagePicker === port1
        })
        assert.equal(ready, true)
      }
      assert.deepEqual(errors, [])
      console.log('OK  遅延起動後のメニュー開閉', android ? 'Android アダプター（模擬）' : 'PWA')
    } finally {
      await context.close()
    }
  }
}
