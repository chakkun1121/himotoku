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

// GitHub can return beta.9 ahead of beta.16. Compare every numeric component
// before picking the first release that has the requested platform's asset.
function compare(a:number[],b:number[]) {
  const index = a.findIndex((n,i)=>n!==b[i])
  return index<0 ? 0 : a[index]-b[index]
}

export function publishedReleases(releases:Release[], beta:boolean) {
  return releases.flatMap(entry=>{
    if(entry?.draft!==false || entry.prerelease!==beta) return []
    const version=parts(entry.tag_name,beta)
    return version ? [{tag:entry.tag_name as string,version,assets:entry.assets??[]}] : []
  }).sort((a,b)=>compare(b.version,a.version))
}

export function newerRelease(build:Build, releases:Release[]) {
  const beta = build.channel === 'beta'
  if(!beta && build.channel !== 'stable') return
  const current = parts('v'+build.version,beta)
  if(!current) return
  for(const {tag,version,assets} of publishedReleases(releases,beta)) {
    if(compare(version,current)<=0) return
    const file=updateFile(build,tag)
    if(build.platform && !file) continue
    if(file && !assets.some(a=>a.state==='uploaded' && a.name===file)) continue
    return tag
  }
}
