import {preferences} from '../packages/ui/preferences'
import { newerRelease, updateURL, type Build } from './releases'
import { windowsUpdate, type WindowsUpdate } from './windows-update'
export { newerRelease } from './releases'

// Both APT channels are built as Debian bundles. Let APT handle all checks.
export async function needsUpdateCheck(bundle:()=>Promise<string|null>) {
  return await bundle() !== 'deb'
}

export function showAptNotice() {
  const section = document.createElement('section')
  section.innerHTML = '<h3>更新</h3><small>APT でアップデートしてください。</small>'
  document.querySelector('.options .build-label')!.before(section)
}

export function setupUpdates(build:Build, open:(tag:string,url:string)=>Promise<void>, windows?:WindowsUpdate) {
  const label = document.querySelector<HTMLElement>('.options .build-label')!
  const cover = document.querySelector<HTMLElement>('main > .build-label')!
  const section = document.createElement('section')
  section.innerHTML = '<h3>更新</h3><label><input type="checkbox">起動時に確認</label><button><span>今すぐ確認</span></button><small role="status"></small>'
  label.before(section)
  const auto = section.querySelector('input')!
  const check = section.querySelector('button')!
  const status = section.querySelector('small')!
  const installer=windows && windowsUpdate(check,windows)
  const key = 'updates:'+build.channel
  const version = key+':'+build.version+':'+(build.suffix??build.platform??'generic')
  auto.checked = preferences.getItem(key) !== 'off'
  auto.onchange = ()=>preferences.setItem(key,auto.checked?'on':'off')
  function show(tag?:string) {
    status.textContent = tag ? '' : '新しい版はありません'
    cover.querySelector('a')?.remove()
    if(!tag) return installer?.clear()
    const links:HTMLAnchorElement[]=[]
    for(const parent of [cover,status]){
      const link = document.createElement('a')
      link.textContent = (build.platform==='ios'?'未署名 IPA をダウンロード ': '更新をダウンロード ')+tag.replace('-beta.','~beta.')
      link.href = updateURL(build,tag)
      link.onclick = event=>{
        event.preventDefault()
        void open(tag,link.href).catch(()=>{link.textContent = 'ダウンロードを開始できませんでした'})
      }
      links.push(link)
      parent.append(link)
    }
    installer?.offer(tag,links,()=>open(tag,updateURL(build,tag)))
  }
  async function refresh(manual=false) {
    check.disabled = true
    installer?.checking(true)
    if(!status.querySelector('a'))status.textContent = '確認中…'
    const controller = new AbortController()
    const timer = setTimeout(()=>controller.abort(),8000)
    try {
      const suffix = build.channel === 'beta' ? '?per_page=100' : '/latest'
      const response = await fetch('https://api.github.com/repos/chakkun1121/himotoku/releases'+suffix,
        {credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal})
      if(!response.ok) throw Error()
      const data = await response.json()
      const releases = Array.isArray(data)?data:[data]
      const tag = newerRelease(build,releases)
      if(!installer || auto.checked || manual)show(tag)
      else if(!status.querySelector('a'))status.textContent=''
      localStorage.setItem(version,JSON.stringify({at:Date.now(),tag}))
    } catch {
      if(!status.querySelector('a'))status.textContent = '更新を確認できませんでした'
    } finally {
      clearTimeout(timer)
      installer?.checking(false)
      check.disabled = installer?.locked() ?? false
    }
  }
  check.onclick = ()=>refresh(true)
  if(installer){
    auto.parentNode!.lastChild!.textContent='起動時と一時間ごとに確認'
    const poll=()=>{if(auto.checked && !check.disabled)void refresh()}
    window.setInterval(poll,3600000)
    auto.addEventListener('change',poll)
    return poll()
  }
  if(!auto.checked) return
  try {
    const cached = JSON.parse(localStorage.getItem(version) || 'null')
    const age = Date.now()-cached?.at
    if(age>=0 && age<3600000){
      show(newerRelease({channel:build.channel,version:build.version},[{tag_name:cached.tag,draft:false,prerelease:build.channel==='beta'}]))
      return
    }
  } catch { /* Ignore damaged cache entries. */ }
  void refresh()
}
