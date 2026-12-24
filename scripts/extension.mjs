import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { strToU8, zipSync } from 'fflate'
import { parseVersion } from './release-version.mjs'
import { betaVersion } from './beta.mjs'

export function buildExtension(version) {
  const beta = version.includes('-beta.')
  if (beta) betaVersion('v' + version)
  const [base, sequence] = version.split('-beta.')
  const parts = parseVersion(base)
  if (beta) parts.push(Number(sequence))
  if (parts.some(n => n > 65535)) throw Error('Chrome 拡張機能の版番号の上限を超えました')
  const read = name => readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8')
  const manifest = JSON.parse(read('manifest.json'))
  manifest.version = parts.join('.')
  manifest.version_name = version
  if (beta) manifest.name += ' ベータ版'
  const name = (beta ? 'himotoku-beta-v' + version : 'himotoku') + '-iiif-ndl.zip'
  const bytes = zipSync({
    'manifest.json': strToU8(JSON.stringify(manifest, null, 2) + '\n'),
    'iiif.js': strToU8(read('iiif.js')),
    'README.md': strToU8(read('README.md'))
  }, {mtime: new Date(2000, 0, 1)})
  return {name, bytes}
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const {name, bytes} = buildExtension(JSON.parse(readFileSync('package.json','utf8')).version)
  mkdirSync('artifacts', {recursive:true})
  writeFileSync('artifacts/' + name, bytes)
  console.log(name)
}
