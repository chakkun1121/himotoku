type Release = {tag_name?: unknown, prerelease?: unknown, draft?: unknown, assets?:{name:string,state:string}[]}
export type Build = {channel:string, version:string, platform?:string}
const downloads:Record<string,string[]>={
  android:['android-arm64-debug.apk'],
  macos:['macos-universal.zip'],
  windows:['windows-x64-setup.exe','windows-arm64-setup.exe'],
  linux:['linux-amd64.AppImage','linux-arm64.AppImage']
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
    const files=downloads[build.platform??'']
    if(beta && files && !files.every(suffix=>entry.assets?.some(a=>
      a.state==='uploaded' && a.name==='himotoku-beta-'+entry.tag_name+'-'+suffix)))continue
    const index = candidate.findIndex((value,i)=>value !== best![i])
    if(index >= 0 && candidate[index] > best[index]) {
      best = candidate
      tag = entry.tag_name as string
    }
  }
  return tag
}
