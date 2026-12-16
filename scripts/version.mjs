import { readFileSync, writeFileSync } from 'node:fs'
import { betaVersion } from './beta.mjs'
import { pathToFileURL } from 'node:url'

// Each push to main creates a unique run. Re-running it keeps the same version.
export function buildVersion(base, firstRun, run) {
  const [major, minor, patch] = base.split('.').map(Number)
  const next = patch + run - firstRun
  if (![major, minor, patch, firstRun, run, next].every(Number.isSafeInteger) || run < firstRun || next < 0)
    throw new Error('リリースの基準バージョンと実行番号を確認してください')
  return [major, minor, next].join('.')
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const read = file => readFileSync(file, 'utf8')
  const pkg = JSON.parse(read('package.json'))
  const beta = process.argv[2] === '--beta'
  const version = beta ? betaVersion(process.argv[3])
    : buildVersion(pkg.version, pkg.releaseBaseRun, Number(process.argv[2]))
  const update = (file, pattern, replacement) => {
    const input = read(file)
    if (!pattern.test(input)) throw new Error('バージョンが見つかりません ' + file)
    writeFileSync(file, input.replace(pattern, replacement))
  }
  for (const file of ['package.json', 'src-tauri/tauri.conf.json'])
    update(file, /"version": "[0-9.]+"/, '"version": "' + version + '"')
  for (const file of ['src-tauri/tauri.conf.json', 'src-tauri/tauri.android.conf.json'])
    update(file, /himotoku\/[0-9.]+/, 'himotoku/' + version)
  for (const file of ['src-tauri/Cargo.toml', 'src-tauri/Cargo.lock'])
    update(file, /name = "himotoku"\r?\nversion = "[0-9.]+"/, 'name = "himotoku"\nversion = "' + version + '"')
  if (beta)
    update('src-tauri/tauri.conf.json', /"identifier": "com\.chakkun1121\.himotoku"/, '"identifier": "com.chakkun1121.himotokubeta"')
  if (process.platform === 'win32')
    update('src-tauri/tauri.conf.json', /X11; Linux x86_64/, 'Windows NT 10.0; Win64; x64')
  writeFileSync('public/version.json', JSON.stringify({ version, channel: beta ? 'beta' : 'stable' }) + '\n')
  console.log(version)
}
