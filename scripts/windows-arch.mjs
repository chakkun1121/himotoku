import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function verifyMachine(bytes, arch) {
  const machine = { x64: 0x8664, arm64: 0xaa64 }[arch]
  const pe = bytes.length >= 64 ? bytes.readUInt32LE(0x3c) : 0
  if (!machine || pe < 64 || pe + 6 > bytes.length || bytes.readUInt16LE(0) !== 0x5a4d ||
      bytes.readUInt32LE(pe) !== 0x4550 || bytes.readUInt16LE(pe + 4) !== machine)
    throw Error('Windows 実行ファイルの CPU が一致しません ' + arch)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  verifyMachine(readFileSync(process.argv[2]), process.argv[3])
  console.log(process.argv[2], process.argv[3], 'OK')
}
