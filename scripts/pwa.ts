import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'

// Only the Pages build has a guide. Tauri still boots the viewer at index.html.
const app = (await Bun.file('dist/index.html').text()).replace('<head>',
  '<head>\n  <base href="/">\n  <script defer src="/register.js"></script>')
await mkdir('dist/app', {recursive:true})
await Bun.write('dist/app/index.html', app)
const {version} = await Bun.file('public/version.json').json()
const release = 'https://github.com/chakkun1121/himotoku/releases/download/v'+version
await mkdir('dist/download', {recursive:true})
await Bun.write('dist/download/index.html', (await Bun.file('pwa/download.html').text())
  .replaceAll('__RELEASE__', release).replaceAll('__VERSION__', version))
const font = Array.from(new Bun.Glob('*.ttf').scanSync('dist/assets')).find(name=>name.includes('衡山'))
const [noto] = new Bun.Glob('noto-ui-*.woff2').scanSync('dist/assets')
if (!font || !noto) throw Error('フォントが見つかりません')
await Bun.write('dist/guide.css', (await Bun.file('pwa/guide.css').text()).replace('__FONT__', font).replace('__NOTO__', noto))
for (const name of ['index.html','register.js','downloads.js']) await Bun.write('dist/'+name, Bun.file('pwa/'+name))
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
