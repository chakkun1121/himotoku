import assert from 'node:assert/strict'
import { adb, delay } from './device.mjs'

export async function clearSystemPrompts() {
  // Some system images show the tutorial despite the secure setting.
  for (let attempt = 0; attempt < 3; attempt++) {
    const path = '/sdcard/himotoku-ui.xml'
    adb('shell', 'rm', '-f', path)
    try {
      adb('shell', 'uiautomator', 'dump', path)
    } catch (error) {
      // API 37 can kill the dumper during shutdown after it wrote the XML.
      if (error.status !== 137 || !error.stdout?.toString().includes('dumped to: ' + path)) throw error
    }
    const ui = adb('exec-out', 'cat', path).toString()
    if (!ui.trimEnd().endsWith('</hierarchy>') && attempt < 2) {
      await delay(1200)
      continue
    }
    assert.ok(ui.trimEnd().endsWith('</hierarchy>'), 'Incomplete Android UI dump')
    // A first-boot launcher or System UI ANR may cover the app on slow runners.
    // Never dismiss a failure dialog for the application under test.
    const systemPrompt = /text="(?:Pixel Launcher|Quickstep|System UI) isn[^"]*responding"/i.test(ui)
    const prompt = systemPrompt
      ? ui.match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
      : ui.match(/text="Got it"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i)
    if (!prompt) break
    console.log(systemPrompt ? 'Waiting for Android system process' : 'Dismissing immersive tutorial')
    const [, left, top, right, bottom] = prompt.map(Number)
    adb('shell', 'input', 'tap', String(Math.floor((left + right) / 2)), String(Math.floor((top + bottom) / 2)))
    await delay(800)
  }
}
