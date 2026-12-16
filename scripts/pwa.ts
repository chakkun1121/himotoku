import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'

// Only the Pages build has a guide. Tauri still boots the viewer at index.html.
const app = (await Bun.file('dist/index.html').text()).replace('<head>',
  '<head>\n  <base href="/">\n  <script defer src="/register.js"></script>')
await mkdir('dist/app', {recursive:true})
await Bun.write('dist/app/index.html', app)
const font = Array.from(new Bun.Glob('*.ttf').scanSync('dist/assets')).find(name=>name.includes('衡山'))
if (!font) throw Error('毛筆フォントが見つかりません')
await Bun.write('dist/guide.css', (await Bun.file('pwa/guide.css').text()).replace('__FONT__', font))
for (const name of ['index.html','register.js']) await Bun.write('dist/'+name, Bun.file('pwa/'+name))
const files = (await Array.fromAsync(new Bun.Glob('**/*').scan({cwd:'dist',onlyFiles:true})))
  .filter(file => file !== 'sw.js' && !file.endsWith('.sources')).sort()
const assets = []
for (const file of files) {
  const digest = createHash('sha256').update(await Bun.file('dist/'+file).bytes()).digest('base64')
  assets.push(['/'+file, 'sha256-'+digest])
}
const acceptedTypes = Object.keys((await Bun.file('public/manifest.webmanifest').json()).file_handlers[0].accept)
const body = [
  'const assets = '+JSON.stringify(assets),
  'const acceptedTypes = '+JSON.stringify(acceptedTypes),
  await Bun.file('packages/file-launch/share-worker.js').text(),
  await Bun.file('pwa/worker.js').text()
].join('\n')
const key='himotoku-'+createHash('sha256').update(body).digest('hex').slice(0,16)
await Bun.write('dist/sw.js', "const version = '"+key+"'\n"+body)
