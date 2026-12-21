type Release = {tag_name?: unknown, prerelease?: unknown, draft?: unknown, assets?:{name:string,state:string}[]}
type Build = {channel:string, version:string, platform?:string}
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

// Both APT channels are built as Debian bundles. Let APT handle all checks.
export async function needsUpdateCheck(bundle:()=>Promise<string|null>) {
  return await bundle() !== 'deb'
}

export function showAptNotice() {
  const section = document.createElement('section')
  section.innerHTML = '<h3>更新</h3><small>APT でアップデートしてください。</small>'
  document.querySelector('.options .build-label')!.before(section)
}

export function setupUpdates(build:Build, open:(tag:string)=>Promise<void>) {
  const label = document.querySelector<HTMLElement>('.options .build-label')!
  const cover = document.querySelector<HTMLElement>('main > .build-label')!
  const section = document.createElement('section')
  section.innerHTML = '<h3>更新</h3><label><input type="checkbox">起動時に確認</label><button><span>今すぐ確認</span></button><small role="status"></small>'
  label.before(section)
  const auto = section.querySelector('input')!
  const check = section.querySelector('button')!
  const status = section.querySelector('small')!
  const key = 'updates:'+build.channel
  const version = key+':'+build.version
  auto.checked = localStorage.getItem(key) !== 'off'
  auto.onchange = ()=>localStorage.setItem(key,auto.checked?'on':'off')
  function show(tag?:string) {
    status.textContent = tag ? '' : '新しい版はありません'
    cover.querySelector('a')?.remove()
    if(!tag) return
    for(const parent of [cover,status]){
      const link = document.createElement('a')
      link.textContent = '更新あり '+tag.replace('-beta.','~beta.')
      link.href = 'https://github.com/chakkun1121/himotoku/releases/tag/'+tag
      link.onclick = event=>{
        event.preventDefault()
        void open(tag).catch(()=>{link.textContent = 'ブラウザーを開けませんでした'})
      }
      parent.append(link)
    }
  }
  async function refresh() {
    check.disabled = true
    status.textContent = '確認中…'
    const controller = new AbortController()
    const timer = setTimeout(()=>controller.abort(),8000)
    try {
      const suffix = build.channel === 'beta' ? '?per_page=10' : '/latest'
      const response = await fetch('https://api.github.com/repos/chakkun1121/himotoku/releases'+suffix,
        {credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal})
      if(!response.ok) throw Error()
      const data = await response.json()
      const releases = Array.isArray(data)?data:[data]
      const tag = newerRelease(build,releases)
      show(tag)
      localStorage.setItem(version,JSON.stringify({at:Date.now(),tag}))
    } catch {
      status.textContent = '更新を確認できませんでした'
    } finally {
      clearTimeout(timer)
      check.disabled = false
    }
  }
  check.onclick = refresh
  if(!auto.checked) return
  try {
    const cached = JSON.parse(localStorage.getItem(version) || 'null')
    const age = Date.now()-cached?.at
    if(age>=0 && age<3600000){
      show(newerRelease(build,[{tag_name:cached.tag,draft:false,prerelease:build.channel==='beta'}]))
      return
    }
  } catch { /* Ignore damaged cache entries. */ }
  void refresh()
}
