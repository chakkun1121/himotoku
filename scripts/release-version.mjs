import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function parseVersion(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value))
    throw Error('バージョンは X.Y.Z の形式で指定してください')
  const parts = value.split('.').map(Number)
  if (!parts.every(Number.isSafeInteger)) throw Error('バージョン番号が大きすぎます')
  return parts
}

export function nextVersion(previous, subjects) {
  const [major, minor, patch] = parseVersion(previous)
  // Opt in to patch releases only when every change is a fix.
  const changes = subjects.filter(s => s !== 'chore: publish apt-dev')
  const fixesOnly = changes.length > 0 && changes.every(s => /^fix(?:\([^)]+\))?:\s+\S/.test(s))
  return fixesOnly ? [major, minor, patch + 1].join('.') : [major, minor + 1, 0].join('.')
}

export function releaseVersion({ preview = false } = {}) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const tag = git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', '--exclude', '*-*', 'HEAD')
  const previous = tag.slice(1)
  const [major] = parseVersion(previous)
  // Re-running a tagged release must never allocate a second number.
  if (!preview && git('rev-parse', tag + '^{commit}') === git('rev-parse', 'HEAD')) return previous
  const base = JSON.parse(readFileSync('package.json','utf8')).version
  const [baseMajor] = parseVersion(base)
  // A major bump requires an explicit source change.
  if (baseMajor > major) return base
  const subjects = git('log', '--no-merges', '--format=%s', tag + '..HEAD').split('\n')
  return nextVersion(previous, subjects)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  console.log(releaseVersion())
}
