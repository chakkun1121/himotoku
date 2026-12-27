import {publishedReleases} from '../src/releases'

const repo = 'chakkun1121/himotoku'
const root = 'https://github.com/'+repo+'/releases'
const platforms = {
  'linux-amd64.AppImage': 'Linux・amd64', 'linux-arm64.AppImage': 'Linux・arm64',
  'windows-x64-setup.exe': 'Windows・x64', 'windows-arm64-setup.exe': 'Windows・ARM64',
  'windows-x64.exe': 'Windows・x64 ポータブル', 'windows-arm64.exe': 'Windows・ARM64 ポータブル',
  'iiif.zip': 'Chrome 拡張機能・IIIF', 'winget.zip': 'Windows・WinGet マニフェスト',
  'ios-unsigned.ipa': 'iPhone・iPad 未署名 IPA（要署名）',
  'macos-universal.zip': 'Mac 共通版', 'android-arm64-debug.apk': 'Android・ARM64'
}
const label = tag => tag.replace('-beta.','~beta.')
const available = (release,name) => release.assets.some(a=>a.name===name && a.state==='uploaded')
const statusText = document.querySelector('#beta-status')
const links = document.querySelector('#beta-links')

async function read(suffix) {
  const result = await fetch('https://api.github.com/repos/'+repo+'/releases'+suffix,
    {credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)})
  if (!result.ok) throw Error()
  return result.json()
}

function showRelease(channel,tag) {
  document.querySelectorAll('[data-'+channel+']').forEach(el=>{el.textContent=label(tag)})
  document.querySelectorAll('[data-notes="'+channel+'"]').forEach(a=>{a.href=root+'/tag/'+tag})
}

async function stable() {
  const [release] = publishedReleases([await read('/latest')],false)
  if (!release) throw Error()
  const {tag} = release
  showRelease('stable',tag)
  for (const link of document.querySelectorAll('[data-deb]')) {
    const file = 'himotoku_'+tag.slice(1)+'_'+link.dataset.deb+'.deb'
    if (available(release,file)) link.href=root+'/download/'+tag+'/'+file
    link.hidden = !available(release,file)
  }
  for (const link of document.querySelectorAll('[data-asset]')) link.hidden=!available(release,link.dataset.asset)
}

async function beta() {
  const releases = publishedReleases(await read('?per_page=100'),true)
  const summary = document.querySelector('#beta-info')
  const latest = releases[0]
  if (!latest) {
    summary.hidden = true
    links.replaceChildren()
    statusText.textContent = '現在、配布中のベータ版はありません。'
    document.querySelectorAll('[data-beta]').forEach(el=>{el.textContent=''})
    return
  }
  const files = []
  let partial = false
  for (const [suffix,title] of Object.entries(platforms)) {
    const filename = r => 'himotoku-beta-'+r.tag+'-'+suffix
    const release = releases.find(r=>available(r,filename(r)))
    if (!release) continue
    if (release!==latest) partial = true
    const a = document.createElement('a')
    a.href = root+'/download/'+release.tag+'/'+filename(release)
    a.textContent = title+(release===latest?'':' '+label(release.tag))
    files.push(a)
  }
  if (!files.length) throw Error()
  links.replaceChildren(...files)
  showRelease('beta',latest.tag)
  summary.hidden = false
  const hashes = summary.querySelector('[data-hashes]')
  hashes.href = root+'/download/'+latest.tag+'/SHA256SUMS'
  hashes.hidden = !available(latest,'SHA256SUMS')
  statusText.textContent = label(latest.tag)+(partial?'（順次公開中）':'')
}

const refresh = document.querySelector('#refresh-releases')
const notice = document.querySelector('#release-notice')
let checked = 0
async function update() {
  if (refresh.disabled) return
  refresh.disabled = true
  notice.textContent = '確認中…'
  const [normal,preview] = await Promise.allSettled([stable(),beta()])
  const failed = []
  if (normal.status==='rejected') failed.push('通常版')
  if (preview.status==='rejected') {
    failed.push('ベータ版')
    if (!links.childElementCount) statusText.textContent='ベータ版の公開状況を確認できませんでした。'
  }
  notice.textContent = failed.length ? failed.join('と')+'の最新情報を取得できません。表示が古い場合があります。' : ''
  checked = Date.now()
  refresh.disabled = false
}

refresh.onclick = update
window.addEventListener('online',update)
window.addEventListener('pageshow',event=>{if(event.persisted) void update()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden && Date.now()-checked>60000) void update()})
setInterval(()=>{if(!document.hidden && navigator.onLine) void update()},600000)
void update()
