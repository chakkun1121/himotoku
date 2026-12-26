import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { adb, app, command, evaluate, wait } from './device.mjs'
import { withImage } from './media.mjs'

export async function checkScanCache() {
  // A solid scan takes little transfer space but exceeds Android's RAM budget.
  const { deflateSync, crc32 } = await import('node:zlib')
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length)
    out.writeUInt32BE(data.length)
    out.write(type, 4)
    data.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4)
    return out
  }
  const name = 'cache-' + Date.now() + '.png'
  const header = Buffer.alloc(13)
  header.writeUInt32BE(8192)
  header.writeUInt32BE(3072, 4)
  header[8] = 8
  header[9] = 2
  writeFileSync(
    name,
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(Buffer.alloc((8192 * 3 + 1) * 3072))),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  )
  const saved = () =>
    adb('shell', 'run-as', app, 'ls', 'cache/decoded-v1')
      .toString()
      .split(/\s+/)
      .filter((s) => s.endsWith('.scan'))
  const before = saved()
  await withImage(
    name,
    name,
    'image/png',
    async () => {
      const entry = await wait(() => saved().find((key) => !before.includes(key)))
      const hasTiles = () =>
        command('Runtime.evaluate', {
          returnByValue: true,
          awaitPromise: true,
          expression: `new Promise(resolve=>{
      const request=indexedDB.open('himotoku-recent')
      request.onsuccess=()=>{
        const db=request.result
        const count=db.transaction('tiles').objectStore('tiles').count('${entry.slice(0, -5)}')
        count.onsuccess=()=>resolve(count.result===1)
        db.close()
      }
    })`,
        })
      await wait(hasTiles)
      await evaluate("document.querySelector('.settings').click(); document.querySelector('.clear-cache').click()")
      await wait(() => evaluate("document.querySelector('.cache-status').textContent.startsWith('消去しました')"))
      assert(!saved().includes(entry))
      assert(!(await hasTiles()))
      await evaluate("document.querySelector('.options .back').click()")
      await evaluate("document.querySelector('.history').click()")
      await wait(() => evaluate(`!!document.querySelector('.recent-list [title="${name}"]')`))
      await evaluate(
        `document.querySelector('.recent-list [title="${name}"]').parentElement.querySelector('.forget').click()`,
      )
      await wait(() => !saved().includes(entry))
      console.log('PASS: Android PNG scan and preview cleared together, history retained')
    },
    () => evaluate("document.querySelector('.install-prompt')?.close()"),
  )
}
