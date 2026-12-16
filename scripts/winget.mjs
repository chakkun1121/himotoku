import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid version')
const id = 'chakkun1121.himotoku'
const home = 'https://github.com/chakkun1121/himotoku'
const installer = 'himotoku-windows-x64.exe'
const sha = createHash('sha256').update(readFileSync(join('artifacts', installer))).digest('hex').toUpperCase()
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
  'InstallerType: portable', 'Scope: user', 'UpgradeBehavior: uninstallPrevious', 'Commands:', '  - himotoku',
  'Installers:', '  - Architecture: x64',
  '    InstallerUrl: ' + home + '/releases/download/v' + version + '/' + installer,
  '    InstallerSha256: ' + sha
])
