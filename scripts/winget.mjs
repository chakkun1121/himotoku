import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { verifyMachine } from './windows-arch.mjs'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid version')
const id = 'chakkun1121.himotoku'
const home = 'https://github.com/chakkun1121/himotoku'
const installers = ['x64', 'arm64'].flatMap(arch => {
  const name = 'himotoku-windows-' + arch + '.exe'
  const bytes = readFileSync(join('artifacts', name))
  verifyMachine(bytes, arch)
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
  'PackageName: himotoku', 'PackageUrl: ' + home, 'License: Proprietary',
  'ShortDescription: 長い絵巻を右から左へスクロールして鑑賞できる画像ビューアー。',
  'Moniker: himotoku', 'ReleaseNotesUrl: ' + home + '/releases/tag/v' + version
])
manifest('installer', '.installer', [
  'InstallerType: portable', 'UpgradeBehavior: uninstallPrevious', 'Commands:', '  - himotoku',
  'Installers:', ...installers
])
