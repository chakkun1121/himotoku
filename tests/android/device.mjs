import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const adb = (...args) => execFileSync('adb', args, { timeout: 15000, maxBuffer: 16 * 1024 * 1024 })
async function wait(check) {
  for (let i = 0; i < 80; i++) {
    const result = await check()
    if (result) return result
    await delay(500)
  }
  throw Error('Timeout: ' + String(check))
}

const app = process.env.HIMOTOKU_TEST_APP || 'com.chakkun1121.himotoku'
assert(['com.chakkun1121.himotoku', 'com.chakkun1121.himotokubeta'].includes(app))
const port = Number(process.env.HIMOTOKU_TEST_PORT || 9222)
const url = await wait(async () => {
  try {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    return pages.find((p) => p.type === 'page')?.webSocketDebuggerUrl
  } catch {
    return false
  }
})
const ws = new WebSocket(url)
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
})
let id = 0
const evaluate = (expression) => command('Runtime.evaluate', { expression, returnByValue: true })
function command(method, params) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error(method)), 10000)
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id !== id) return
      clearTimeout(timeout)
      if (message.error || message.result.exceptionDetails) reject(Error(JSON.stringify(message)))
      else resolve(message.result.result?.value)
    }
    ws.send(JSON.stringify({ id: ++id, method, params }))
  })
}
const shot = (name) => writeFileSync('emulator-results/' + name + '.png', adb('exec-out', 'screencap', '-p'))
const desktop = process.env.HIMOTOKU_FORM === 'desktop'

export { adb, app, command, delay, desktop, evaluate, shot, wait }
export const close = () => ws.close()
export const freeformTask = () =>
  wait(() =>
    adb('shell', 'dumpsys', 'activity', 'activities')
      .toString()
      .split('\n')
      .find((line) => line.includes('Task{') && line.includes(app) && line.includes('mode=freeform')),
  )

export function tap({ x, y, scale }) {
  adb('shell', 'input', 'tap', String(Math.round(x * scale)), String(Math.round(y * scale)))
}
