import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { betaVersion } from './beta.mjs'
import { verifyMachine } from './windows-arch.mjs'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const beta = version.includes('-beta.')
if (beta) betaVersion('v'+version)
else if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid version')
const id = 'chakkun1121.himotoku' + (beta ? '.Beta' : '')
const product = beta ? 'himotoku-beta' : 'himotoku'
const prefix = beta ? product+'-v'+version : product
const home = 'https://github.com/chakkun1121/himotoku'
const installers = ['x64', 'arm64'].flatMap(arch => {
  const base = prefix + '-windows-' + arch
  verifyMachine(readFileSync(join('artifacts', base + '.exe')), arch)
  const name = base + '-setup.exe'
  const bytes = readFileSync(join('artifacts', name))
  if (bytes.length < 64 || bytes.toString('ascii', 0, 2) !== 'MZ') throw Error('Invalid installer ' + name)
  return [
    '  - Architecture: ' + arch,
    '    InstallerUrl: ' + home + '/releases/download/v' + version + '/' + name,
    '    InstallerSha256: ' + createHash('sha256').update(bytes).digest('hex').toUpperCase()
  ]
})
const dir = 'winget'
mkdirSync(dir, { recursive: true })
function manifest(type, suffix, fields) {
  const schema = 'https://aka.ms/winget-manifest.' + type + '.1.10.0.schema.json'
  writeFileSync(join(dir, id + suffix + '.yaml'), [
    '# yaml-language-server: $schema=' + schema, '',
    'PackageIdentifier: ' + id, 'PackageVersion: ' + version,
    ...fields, 'ManifestType: ' + type, 'ManifestVersion: 1.10.0', ''
  ].join('\n'))
}
manifest('version', '', ['DefaultLocale: ja-JP'])
manifest('defaultLocale', '.locale.ja-JP', [
  'PackageLocale: ja-JP', 'Publisher: himotoku', 'PublisherUrl: ' + home,
  'PackageName: '+product, 'PackageUrl: ' + home, 'License: Proprietary',
  'ShortDescription: 長い絵巻を右から左へスクロールして鑑賞できる画像ビューアー。',
  'Moniker: '+product, 'ReleaseNotesUrl: ' + home + '/releases/tag/v' + version
])
manifest('installer', '.installer', [
  'InstallerType: nullsoft', 'Scope: user', 'UpgradeBehavior: install',
  'InstallerSwitches:', '  Silent: /S', '  SilentWithProgress: /S',
  'FileExtensions:', ...JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url)))
    .bundle.fileAssociations.flatMap(({ext}) => ext.map(value => '  - ' + value)),
  'Commands:', '  - '+product,
  'AppsAndFeaturesEntries:', '  - DisplayName: '+product,
  '    Publisher: himotoku', '    ProductCode: '+product,
  'Installers:', ...installers
])
