import assert from 'node:assert/strict'
import { adb, app, delay, evaluate, freeformTask, tap, wait } from './device.mjs'
import { bounds, checkSize, viewport } from './viewport.mjs'
import { clearSystemPrompts } from './prompts.mjs'

export async function checkWindowing() {
  // Exercise a real WindowManager resize, not just a CSS viewport override.
  const original = await viewport()
  try {
    adb('shell', 'wm', 'size', '900x1800')
    await wait(async () => Math.abs((await viewport()).width - original.width) > 20)
    await delay(1000)
    await checkSize('resized')
  } finally {
    adb('shell', 'wm', 'size', 'reset')
  }
  await wait(async () => Math.abs((await viewport()).width - original.width) <= 1)
  await delay(1000)
  await checkSize('restored')
  await clearSystemPrompts()
  adb('shell', 'input', 'keyevent', '4')
  await wait(() =>
    evaluate("!document.querySelector('.touch-fullscreen') && document.querySelector('nav')?.hidden===false"),
  )
  // Keep the same live WebView while entering a freeform desktop window.
  adb('shell', 'wm', 'fixed-to-user-rotation', 'enabled')
  const landscape = () => adb('shell', 'wm', 'user-rotation', 'lock', '1')
  landscape()
  const component = app + '/.MainActivity'
  const launch = (mode) =>
    console.log(
      adb(
        'shell',
        'am',
        'start',
        '-W',
        '--windowingMode',
        mode,
        '--activity-single-top',
        '-n',
        component,
      ).toString(),
    )
  await evaluate('window.__desktopSession = true')
  launch('5')
  landscape()
  await delay(1800)
  const task = await freeformTask()
  console.log('desktop task', task)
  assert(task, 'the test activity must be in a freeform task')
  const taskId = task.match(/#(\d+)/)[1]
  for (const width of [1200, 1680]) {
    adb('shell', 'am', 'task', 'resize', taskId, '120', '100', String(120 + width), '950')
    await wait(async () => {
      const frame = await viewport()
      return Math.abs(frame.width * frame.scale - width) <= 4
    })
    await delay(1000)
    await checkSize('desktop-' + width, true)
  }
  // The API 37 phone image can show a freeform task without caption buttons.
  // Maximize through WindowManager and verify the actual rendered surface.
  launch('1')
  await wait(async () => Math.abs((await viewport()).width - original.width) <= 1)
  await delay(1200)
  await checkSize('phone')
  // Repeat without a manual task resize to catch a stale freeform crop.
  launch('5')
  landscape()
  await wait(async () => (await viewport()).width < original.width - 20)
  await delay(1200)
  await checkSize('desktop-again', true)
  launch('1')
  await wait(async () => Math.abs((await viewport()).width - original.width) <= 1)
  await delay(1200)
  await checkSize('forced-phone')
  assert.equal(await evaluate('window.__desktopSession'), true)
  const button = await bounds()
  tap(button)
  await wait(() => evaluate("document.querySelector('nav').hidden"))
  console.log('PASS: Android desktop maximize, forced restore, WebView continuity and touch')
}
