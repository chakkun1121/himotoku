import { webLimitBytes } from '../packages/file-launch/web-limit'
import { createHash } from 'node:crypto'
import { cp, mkdir } from 'node:fs/promises'

const beta=process.argv.includes('--beta')
const base=beta?'/app-beta/':'/'
const out=beta?'dist/app-beta':'dist'
const manifest=await Bun.file('public/manifest.webmanifest').json()
if(beta){
  const app=(await Bun.file(out+'/index.html').text()).replace('<head>',
    '<head>\n  <base href="/app-beta/">\n  <script defer src="/app-beta/register.js"></script>')
  await Bun.write(out+'/index.html',app)
  manifest.name='ひもとく ベータ版'
  manifest.short_name=manifest.name
  manifest.related_applications[0].id=new URL('/app-beta/',manifest.related_applications[0].id).href
  manifest.protocol_handlers=[{protocol:'web+himotokubeta',url:'./#%s'}]
  manifest.start_url=manifest.file_handlers[0].action='./'
  await Bun.write(out+'/manifest.webmanifest', JSON.stringify(manifest))
  await Bun.write(out+'/register.js',Bun.file('pwa/register.js'))
}else{
  // Only the Pages build has a guide. Tauri still boots the viewer at index.html.
  const app = (await Bun.file('dist/index.html').text()).replace('<head>',
    '<head>\n  <base href="/">\n  <script defer src="/register.js"></script>')
  await mkdir('dist/app', {recursive:true})
  await Bun.write('dist/app/index.html', app)
  await cp('.astro/guide', 'dist', {recursive:true})
  await cp('docs/screenshots', 'dist/screenshots', {recursive:true})
  const font = Array.from(new Bun.Glob('*.ttf').scanSync('dist/assets')).find(name=>name.includes('衡山'))
  const [noto] = new Bun.Glob('noto-ui-*.woff2').scanSync('dist/assets')
  if (!font || !noto) throw Error('フォントが見つかりません')
  await Bun.write('dist/guide.css', (await Bun.file('pwa/guide.css').text()).replace('__FONT__', font).replace('__NOTO__', noto)
    .replace('__MARK__', Buffer.from(await Bun.file('assets/fonts/vertical-mark.woff').arrayBuffer()).toString('base64')))
  await Bun.write('dist/register.js',Bun.file('pwa/register.js'))
  await Bun.build({entrypoints:['pwa/downloads.js'],outdir:'dist',format:'iife',target:'browser'})
}
const files = (await Array.fromAsync(new Bun.Glob('**/*').scan({cwd:out,onlyFiles:true})))
  .filter(file => !file.startsWith('app-beta/') && file !== 'sw.js' && !file.endsWith('.sources')).sort()
const assets = []
for (const file of files) {
  const digest = createHash('sha256').update(await Bun.file(out+'/'+file).bytes()).digest('base64')
  assets.push([base+file, 'sha256-'+digest])
}
const acceptedTypes = Object.keys(manifest.file_handlers[0].accept)
const body = [
  'const beta = '+beta,
  'const webLimitBytes = '+webLimitBytes,
  'const base = '+JSON.stringify(base),
  'const assets = '+JSON.stringify(assets),
  'const acceptedTypes = '+JSON.stringify(acceptedTypes),
  await Bun.file('packages/file-launch/share-worker.js').text(),
  await Bun.file('pwa/worker.js').text()
].join('\n')
const key=(beta?'himotoku-beta-':'himotoku-')+createHash('sha256').update(body).digest('hex').slice(0,16)
await Bun.write(out+'/sw.js', "const version = '"+key+"'\n"+body)
