import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { verifyMachine, verifyInstalled } from '../scripts/windows-arch.mjs'

function header(machine: number) {
  const bytes = Buffer.alloc(128)
  bytes.write('MZ')
  bytes.writeUInt32LE(0x40, 0x3c)
  bytes.write('PE', 0x40)
  bytes.writeUInt16LE(machine, 0x44)
  return bytes
}

test('Windows の CPU 取り違えや不正な PE ヘッダーを公開前に拒否', () => {
  expect(() => verifyMachine(header(0x8664),'arm64')).toThrow()
  expect(() => verifyMachine(header(0xaa64),'x64')).toThrow()
  expect(() => verifyMachine(header(0x14c),'x64')).toThrow()
  expect(() => verifyMachine(Buffer.alloc(3),'arm64')).toThrow()
})

for (const [version,product,id,prefix] of [
  ['0.3.0','himotoku','chakkun1121.himotoku','himotoku'],
  ['0.6.0-beta.10','himotoku-beta','chakkun1121.himotoku.Beta','himotoku-beta-v0.6.0-beta.10']
]) test(product+' の WinGet コマンドと CPU 別のファイル・ハッシュを配布', () => {
  const root = mkdtempSync(join(tmpdir(),'himotoku-winget-'))
  try {
    mkdirSync(join(root,'artifacts'))
    writeFileSync(join(root,'package.json'), JSON.stringify({version}))
    const binaries = { x64: header(0x8664), arm64: header(0xaa64) }
    for (const [arch,bytes] of Object.entries(binaries)) {
      writeFileSync(join(root,'artifacts',`${prefix}-windows-${arch}.exe`),bytes)
      writeFileSync(join(root,'artifacts',`${prefix}-windows-${arch}-setup.exe`),Buffer.concat([header(0x14c),bytes]))
    }
    execFileSync('node',[resolve('scripts/winget.mjs')],{cwd:root})
    const yaml = readFileSync(join(root,'winget/'+id+'.installer.yaml'),'utf8')
    const manifest = Bun.YAML.parse(yaml) as any
    expect(manifest.PackageIdentifier).toBe(id)
    expect(manifest.PackageVersion).toBe(version)
    expect(manifest.AppsAndFeaturesEntries[0].ProductCode).toBe(product)
    expect(manifest.Commands).toEqual([product])
    expect(manifest.InstallerType).toBe('nullsoft')
    expect(manifest.Scope).toBe('user')
    expect(manifest.InstallerSwitches).toEqual({ Silent:'/S', SilentWithProgress:'/S' })
    const hooks = readFileSync('src-tauri/windows/hooks.nsh','utf8')
    const extensions = [...hooks.matchAll(/!insertmacro ImageType \S+ (\w+)/g)].map(m => m[1])
    expect(extensions.sort()).toEqual(manifest.FileExtensions.sort())
    for (const [arch,bytes] of Object.entries(binaries)) {
      const hash = createHash('sha256').update(header(0x14c)).update(bytes).digest('hex').toUpperCase()
      expect(yaml).toContain([
        `  - Architecture: ${arch}`,
        `    InstallerUrl: https://github.com/chakkun1121/himotoku/releases/download/v${version}/${prefix}-windows-${arch}-setup.exe`,
        `    InstallerSha256: ${hash}`
      ].join('\n'))
    }
  } finally { rmSync(root,{recursive:true,force:true}) }
})

test('NSIS 版は Tauri の識別子以外の差分を拒否', () => {
  const portable = Buffer.concat([header(0xaa64), Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK')])
  const installed = Buffer.concat([header(0xaa64), Buffer.from('__TAURI_BUNDLE_TYPE_VAR_NSS')])
  verifyInstalled(portable, installed, 'arm64')
  expect(() => verifyInstalled(portable, portable, 'arm64')).toThrow()
  installed[100] = 1
  expect(() => verifyInstalled(portable, installed, 'arm64')).toThrow()
})
