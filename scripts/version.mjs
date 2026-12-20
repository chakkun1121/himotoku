import { readFileSync, writeFileSync } from 'node:fs'
import { betaVersion } from './beta.mjs'
import { pathToFileURL } from 'node:url'

import { parseVersion } from './release-version.mjs'

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const read = file => readFileSync(file, 'utf8')
  const beta = process.argv[2] === '--beta'
  if (!beta && process.argv[2] !== '--stable') throw Error('配布種別を指定してください')
  const version = beta ? betaVersion(process.argv[3]) : parseVersion(process.argv[3]).join('.')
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
  if (beta) {
    for (const file of ['src-tauri/tauri.conf.json', 'src-tauri/tauri.android.conf.json']) {
      const config = JSON.parse(read(file))
      if (file === 'src-tauri/tauri.conf.json') {
        config.productName = 'himotoku-beta'
        if (process.platform === 'win32') config.mainBinaryName = config.productName
        config.identifier = 'com.chakkun1121.himotokubeta'
      }
      config.app.windows[0].title = 'himotoku-beta'
      writeFileSync(file, JSON.stringify(config, null, 2) + '\n')
    }
  }
  // The two Android package IDs have independent, monotonically increasing workflows.
  if (process.env.GITHUB_RUN_NUMBER) {
    const code = 1000000 + Number(process.env.GITHUB_RUN_NUMBER)
    if (!Number.isInteger(code) || code <= 1000000 || code > 2100000000)
      throw Error('Invalid Android versionCode')
    const file = 'src-tauri/tauri.android.conf.json'
    const config = JSON.parse(read(file))
    config.bundle.android.versionCode = code
    writeFileSync(file, JSON.stringify(config, null, 2) + '\n')
  }
  if (process.platform === 'win32')
    update('src-tauri/tauri.conf.json', /X11; Linux x86_64/, 'Windows NT 10.0; Win64; ' + (process.env.RUNNER_ARCH === 'ARM64' || process.arch === 'arm64' ? 'ARM64' : 'x64'))
  if (process.platform === 'darwin')
    update('src-tauri/tauri.conf.json', /X11; Linux x86_64/, 'Macintosh; Intel Mac OS X 10_15_7')
  writeFileSync('public/version.json', JSON.stringify({ version, channel: beta ? 'beta' : 'stable' }) + '\n')
  console.log(version)
}
