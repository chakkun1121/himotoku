import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function verifyMachine(bytes, arch) {
  const machine = { x64: 0x8664, arm64: 0xaa64 }[arch]
  const pe = bytes.length >= 64 ? bytes.readUInt32LE(0x3c) : 0
  if (!machine || pe < 64 || pe + 6 > bytes.length || bytes.readUInt16LE(0) !== 0x5a4d ||
      bytes.readUInt32LE(pe) !== 0x4550 || bytes.readUInt16LE(pe + 4) !== machine)
    throw Error('Windows 実行ファイルの CPU が一致しません ' + arch)
}

export function verifyInstalled(portable, installed, arch) {
  verifyMachine(installed, arch)
  // Tauri restores the portable marker after bundling the NSIS payload.
  const expected = Buffer.from(portable)
  const marker = '__TAURI_BUNDLE_TYPE_VAR_UNK'
  const offset = expected.indexOf(marker)
  if (offset < 0 || offset !== expected.lastIndexOf(marker)) throw Error('Unexpected Tauri bundle marker')
  expected.write('__TAURI_BUNDLE_TYPE_VAR_NSS', offset)
  if (!expected.equals(installed)) throw Error('Installed executable mismatch')
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const portable = readFileSync(process.argv[2])
  verifyMachine(portable, process.argv[3])
  if (process.argv[4]) verifyInstalled(portable, readFileSync(process.argv[4]), process.argv[3])
  console.log(process.argv[2], process.argv[3], 'OK')
}
