type Release = {tag_name?: unknown, prerelease?: unknown, draft?: unknown, assets?:{name:string,state:string}[]}
export type Build = {channel:string, version:string, platform?:string, suffix?:string}
export function updateFile(build:Build, tag:string) {
  const beta = build.channel === 'beta'
  const prefix = beta ? 'himotoku-beta-'+tag+'-' : 'himotoku-'
  if(build.platform==='android') return prefix+(beta?'android-arm64-debug.apk':'arm64-debug.apk')
  if(build.platform==='ios') return prefix+'ios-unsigned.ipa'
  if(build.suffix) return prefix+build.suffix
}

export function updateURL(build:Build,tag:string) {
  const root = 'https://github.com/chakkun1121/himotoku/releases/'
  const file = updateFile(build,tag)
  return root+(file?'download/'+tag+'/'+file:'tag/'+tag)
}

function parts(tag:unknown, beta:boolean) {
  if(typeof tag !== 'string') return
  const match = /^v(\d+)\.(\d+)\.(\d+)(?:-beta\.([1-9]\d*))?$/.exec(tag)
  if(!match || !!match[4] !== beta) return
  const numbers = match.slice(1, beta ? 5 : 4).map(Number)
  if(numbers.every(Number.isSafeInteger)) return numbers
}

export function newerRelease(build:Build, releases:Release[]) {
  const beta = build.channel === 'beta'
  if(!beta && build.channel !== 'stable') return
  let best = parts('v'+build.version,beta)
  if(!best) return
  let tag:string|undefined
  for(const entry of releases) {
    if(entry?.draft !== false || entry.prerelease !== beta) continue
    const candidate = parts(entry.tag_name,beta)
    if(!candidate) continue
    const file=updateFile(build,entry.tag_name as string)
    if(build.platform && !file) continue
    if(file && !entry.assets?.some(a=>a.state==='uploaded' && a.name===file)) continue
    const index = candidate.findIndex((value,i)=>value !== best![i])
    if(index >= 0 && candidate[index] > best[index]) {
      best = candidate
      tag = entry.tag_name as string
    }
  }
  return tag
}
