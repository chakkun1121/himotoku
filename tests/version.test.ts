import { betaVersion, nextBeta } from '../scripts/beta.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from 'bun:test'
import { buildVersion } from '../scripts/version.mjs'

test('main の実行ごとにパッチだけを更新し、再実行は同じ版にする', () => {
  expect(buildVersion('0.1.1', 5, 5)).toBe('0.1.1')
  expect(buildVersion('0.1.1', 5, 6)).toBe('0.1.2')
  expect(buildVersion('0.1.1', 5, 6)).toBe('0.1.2')
  expect(buildVersion('1.0.0', 20, 20)).toBe('1.0.0')
  expect(() => buildVersion('1.0.0', 20, 19)).toThrow()
})

test('ベータ版は次のパッチに連番を付け、正式版の番号を消費しない', () => {
  const tags = ['v0.1.9', 'v0.1.19', 'v0.1.20-beta.2', 'v0.1.20-beta.10', 'v0.1.19-beta.20']
  expect(nextBeta(tags)).toBe('v0.1.20-beta.11')
  expect(nextBeta([...tags,'v0.1.20'])).toBe('v0.1.21-beta.1')
  expect(nextBeta(['v0.9.99'])).toBe('v0.9.100-beta.1')
  expect(betaVersion('v0.1.20-beta.1')).toBe('0.1.20-beta.1')
  for (const tag of ['v0.1.20', 'v0.1.20-beta.0', 'v0.1.20-beta.01', 'v0.1.20-beta.1/extra'])
    expect(() => betaVersion(tag)).toThrow()
})

test('正式版とベータ版で表示、アプリID、UA、Rust の版を一致させる', () => {
  // Use the unstamped base even when CI has already stamped its checkout.
  const dir = mkdtempSync(join(tmpdir(), 'himotoku-version-'))
  try {
    for (const path of ['public', 'src-tauri']) mkdirSync(join(dir,path))
    for (const [args, version, channel] of [
      [['11'], '0.1.7', 'stable'],
      [['--beta', 'v0.1.20-beta.1'], '0.1.20-beta.1', 'beta']
    ] as const) {
      const read = (path: string) => readFileSync(join(dir, path), 'utf8')
      const write = (path: string, text: string) => writeFileSync(join(dir, path), text)
      write('package.json', '{"version": "0.1.7", "releaseBaseRun": 11}')
      const ua = '{"userAgent": "X11; Linux x86_64 himotoku/0.1.7"}'
      const app = '{"windows": [' + ua + ']}'
      write('src-tauri/tauri.conf.json',
        '{"version": "0.1.7", "identifier": "com.chakkun1121.himotoku", "app":' + app + '}')
      write('src-tauri/tauri.android.conf.json', '{"app":' + app + '}')
      for (const file of ['Cargo.toml', 'Cargo.lock'])
        write('src-tauri/' + file, 'name = "himotoku"\r\nversion = "0.1.7"')
      execFileSync('node', [resolve('scripts/version.mjs'), ...args], { cwd:dir })
      expect(JSON.parse(read('public/version.json'))).toEqual({version,channel})
      expect(JSON.parse(read('package.json')).version).toBe(version)
      const config = JSON.parse(read('src-tauri/tauri.conf.json'))
      expect(config.version).toBe(version)
      expect(config.identifier).toBe('com.chakkun1121.himotoku' + (channel==='beta' ? 'beta' : ''))
      expect(JSON.parse(read('src-tauri/tauri.android.conf.json')).app.windows[0].userAgent)
        .toEndWith('himotoku/' + version)
      for (const file of ['Cargo.toml', 'Cargo.lock'])
        expect(read('src-tauri/' + file)).toContain('name = "himotoku"\nversion = "' + version + '"')
    }
  } finally { rmSync(dir, { recursive:true, force:true }) }
})
