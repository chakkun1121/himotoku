// Build a separate test executable with the packaged frontend and the native WebView.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const { platform, arch } = process
const release = !process.argv.includes('--debug')
const host = execFileSync('rustc', ['-vV'], { encoding: 'utf8' }).match(/^host: (.+)$/m)[1]
let target
if (platform === 'darwin') target = host // Match the universal build's Cargo cache.
if (platform === 'win32') {
  const cpu = (process.env.RUNNER_ARCH || arch).toLowerCase() === 'arm64' ? 'aarch64' : 'x86_64'
  if (!host.startsWith(cpu + '-')) target = cpu + '-pc-windows-msvc'
}
const args = [
  'build',
  '--locked',
  '--manifest-path',
  'src-tauri/Cargo.toml',
  '--example',
  'viewer_startup',
  '--features',
  'tauri/custom-protocol',
]
if (release) args.push('--release')
if (target) args.push('--target', target)
execFileSync('cargo', args, { stdio: 'inherit' })
const binary = join(
  process.env.CARGO_TARGET_DIR || 'src-tauri/target',
  target || '',
  release ? 'release' : 'debug',
  'examples',
  platform === 'win32' ? 'viewer_startup.exe' : 'viewer_startup',
)
const options = { stdio: ['ignore', 'pipe', 'inherit'], timeout: 90000, encoding: 'utf8' }
const output =
  platform === 'linux' ? execFileSync('xvfb-run', ['-a', binary], options) : execFileSync(binary, [], options)
process.stdout.write(output)
// Closing the last window may also exit Tauri with code 0.
if (!output.includes('PASS: viewer open and close (')) throw Error('Viewer ended before menu verification')
