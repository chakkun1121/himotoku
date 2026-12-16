import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { parseVersion, releaseVersion } from './release-version.mjs'

export function devVersion(target, count) {
  if (!Number.isSafeInteger(count) || count < 1) throw Error('履歴の件数が不正です')
  return parseVersion(target).join('.') + '~dev.' + count
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  if (git('rev-parse', '--is-shallow-repository') !== 'false') throw Error('全履歴が必要です')
  console.log(devVersion(releaseVersion({preview:true}), Number(git('rev-list','--count','HEAD'))))
}
