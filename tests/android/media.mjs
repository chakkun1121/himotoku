import { fileURLToPath } from 'node:url'
import { adb, app, evaluate, wait } from './device.mjs'

const base = 'content://media/external/file'

export async function withImage(path, name, mime, check, beforeOpen) {
  adb('push', path, '/sdcard/Download/' + name)
  const id = await wait(
    () =>
      adb(
        'shell',
        'content',
        'query',
        '--uri',
        base,
        '--projection',
        '_id',
        '--where',
        `"_display_name='${name}'"`,
      )
        .toString()
        .match(/_id=(\d+)/)?.[1],
  )
  try {
    if (beforeOpen) await beforeOpen()
    adb(
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-t',
      mime,
      '-d',
      base + '/' + id,
      '--grant-read-uri-permission',
      '-p',
      app,
    )
    await wait(() => evaluate(`document.title.includes('${name}')`))
    await check()
  } finally {
    adb('shell', 'content', 'delete', '--uri', base + '/' + id)
  }
}

export async function withGreenImage(fixture, ext, check) {
  const path = fileURLToPath(new URL('../fixtures/' + fixture, import.meta.url))
  const name = 'himotoku-' + Date.now() + '.' + ext
  const mime = ext === 'tif' ? 'image/tiff' : 'image/' + ext
  await withImage(path, name, mime, async () => {
    await wait(() =>
      evaluate(
        `(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===180})()`,
      ),
    )
    await check()
  })
}
