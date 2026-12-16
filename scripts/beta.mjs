import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const number = '(0|[1-9]\\d*)'
const stable = new RegExp('^v' + [number, number, number].join('\\.') + '$')
const beta = new RegExp('^v' + [number, number, number].join('\\.') + '-beta\\.([1-9]\\d*)$')

export function betaVersion(tag) {
  const match = beta.exec(tag)
  if (!match || !match.slice(1).every(n => Number.isSafeInteger(Number(n))))
    throw Error('ベータ版のタグは vX.Y.Z-beta.N の形式で指定してください')
  return tag.slice(1)
}

export function nextBeta(tags) {
  const versions = tags.map(tag => stable.exec(tag)).filter(Boolean)
    .map(match => match.slice(1).map(Number))
    .sort((a,b) => b[0]-a[0] || b[1]-a[1] || b[2]-a[2])
  if (!versions.length) throw Error('正式版のタグがありません')
  const [major, minor, patch] = versions[0]
  const prefix = 'v' + [major, minor, patch+1].join('.') + '-beta.'
  const last = tags.filter(tag => tag.startsWith(prefix) && beta.test(tag))
    .reduce((max, tag) => Math.max(max, Number(tag.slice(prefix.length))), 0)
  const tag = prefix + (last+1)
  betaVersion(tag)
  return tag
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const refs = git('ls-remote', '--refs', 'origin', 'refs/heads/dev', 'refs/tags/v*')
    .split('\n').map(row => row.split('\t'))
  const tag = nextBeta(refs.map(([,name]) => name.replace(/^refs\/tags\//, '')))
  console.log(tag)
  if (process.argv[2] === '--publish') {
    const sha = git('rev-parse', 'HEAD')
    if (git('branch', '--show-current') !== 'dev' || git('status', '--porcelain') ||
        !refs.some(([id,name]) => name === 'refs/heads/dev' && id === sha))
      throw Error('変更をコミットし、dev と origin/dev を一致させてください')
    git('push', 'origin', sha + ':refs/tags/' + tag)
  }
}
