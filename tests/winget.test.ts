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

test('WinGet で共通のコマンドと CPU 別のファイル・ハッシュを配布', () => {
  const root = mkdtempSync(join(tmpdir(),'himotoku-winget-'))
  try {
    mkdirSync(join(root,'artifacts'))
    writeFileSync(join(root,'package.json'), JSON.stringify({version:'0.3.0'}))
    const binaries = { x64: header(0x8664), arm64: header(0xaa64) }
    for (const [arch,bytes] of Object.entries(binaries))
      writeFileSync(join(root,'artifacts',`himotoku-windows-${arch}.exe`),bytes)
    execFileSync('node',[resolve('scripts/winget.mjs')],{cwd:root})
    const yaml = readFileSync(join(root,'winget/chakkun1121.himotoku.installer.yaml'),'utf8')
    expect(yaml).toContain('Commands:\n  - himotoku\n')
    for (const [arch,bytes] of Object.entries(binaries)) {
      const hash = createHash('sha256').update(bytes).digest('hex').toUpperCase()
      expect(yaml).toContain([
        `  - Architecture: ${arch}`,
        `    InstallerUrl: https://github.com/chakkun1121/himotoku/releases/download/v0.3.0/himotoku-windows-${arch}.exe`,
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
