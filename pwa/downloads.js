const copy = document.querySelector('#copy')
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText('curl -fL https://github.com/chakkun1121/himotoku/releases/latest/download/install.sh -o install.sh && sh install.sh')
    copy.textContent = 'コピーしました'
  } catch { copy.textContent = 'コピーできませんでした' }
}

// Debian packages include the exact version in their filenames. Keep the
// published page's working links when GitHub is offline or rate limited.
async function stable() {
  const endpoint = 'https://api.github.com/repos/chakkun1121/himotoku/releases/latest'
  const result = await fetch(endpoint, {credentials:'omit', cache:'no-store'})
  if (!result.ok) return
  const {tag_name:tag, assets, draft, prerelease} = await result.json()
  if (draft !== false || prerelease !== false || !/^v\d+\.\d+\.\d+$/.test(tag)) return
  const packages = [...document.querySelectorAll('[data-deb]')].map(link =>
    [link, 'himotoku_'+tag.slice(1)+'_'+link.dataset.deb+'.deb'])
  if (!packages.every(([,file])=>assets.some(a=>a.name===file && a.state==='uploaded'))) return
  for (const [link,file] of packages)
    link.href = 'https://github.com/chakkun1121/himotoku/releases/download/'+tag+'/'+file
  document.querySelectorAll('[data-stable]').forEach(label=>{label.textContent=tag})
}
stable().catch(()=>{})

const statusText = document.querySelector('#beta-status')
const links = document.querySelector('#beta-links')
const platforms = {
  'linux-amd64.AppImage': 'Linux・amd64', 'linux-arm64.AppImage': 'Linux・arm64',
  'windows-x64-setup.exe': 'Windows・x64', 'windows-arm64-setup.exe': 'Windows・ARM64',
  'windows-x64.exe': 'Windows・x64 ポータブル', 'windows-arm64.exe': 'Windows・ARM64 ポータブル',
  'iiif-ndl.zip': 'Chrome 拡張機能・国立国会図書館',
  'winget.zip': 'Windows・WinGet マニフェスト',
  'ios-unsigned.ipa': 'iPhone・iPad 未署名 IPA（要署名）',
  'macos-universal.zip': 'Mac 共通版', 'android-arm64-debug.apk': 'Android・ARM64'
}
async function beta() {
  const repo = 'chakkun1121/himotoku'
  const result = await fetch('https://api.github.com/repos/'+repo+'/releases?per_page=100', {credentials:'omit'})
  if (!result.ok) throw Error()
  const releases = (await result.json()).filter(r => r.prerelease && !r.draft &&
    /^v\d+\.\d+\.\d+-beta\.\d+$/.test(r.tag_name))
  if (!releases.length) {
    statusText.textContent = '現在、配布中のベータ版はありません。'
    return
  }
  const versions=new Set()
  for (const [suffix,label] of Object.entries(platforms)) {
    const release=releases.find(r=>r.assets.some(a=>a.state==='uploaded' && a.name==='himotoku-beta-'+r.tag_name+'-'+suffix))
    if(!release)continue
    versions.add(release.tag_name)
    const file = 'himotoku-beta-'+release.tag_name+'-'+suffix
    const a = document.createElement('a')
    a.href = 'https://github.com/'+repo+'/releases/download/'+release.tag_name+'/'+file
    a.textContent = label+(release===releases[0]?'':' '+release.tag_name.replace('-beta.','~beta.'))
    links.append(a)
  }
  if (!links.childElementCount) throw Error()
  statusText.textContent = releases[0].tag_name.replace("-beta.", "~beta.")+
    (versions.size>1 || !versions.has(releases[0].tag_name)?'（順次公開中）':'')
}
beta().catch(() => {statusText.textContent = 'ベータ版の公開状況を確認できませんでした。'})

// Keep the platform list available even when UA reduction hides the CPU.
async function recommend() {
  const ua = navigator.userAgent
  const link = document.querySelector('#recommended')
  function offer(label, selector) {
    link.href = document.querySelector(selector).href
    link.textContent = label
  }
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1))
    return offer('iPhone・iPad で開く', '#ios a[href="/app/"]')
  if (/Android/i.test(ua)) return offer('Android 版を入手', '#android a[href$=".apk"]')
  if (/CrOS/i.test(ua)) return
  if (/Windows/i.test(ua)) {
    let arm = /ARM64|aarch64/i.test(ua)
    try {
      const info = await navigator.userAgentData?.getHighEntropyValues(['architecture'])
      arm ||= info?.architecture === 'arm'
    } catch { /* The architecture hint is optional. */ }
    const cpu = arm ? 'arm64' : 'x64'
    return offer('Windows '+cpu+' 版を入手', '#windows a[href$="-'+cpu+'-setup.exe"]')
  }
  if (/Macintosh|Mac OS X/i.test(ua)) return offer('Mac 版を入手', '#mac a')
  if (/Linux/i.test(ua)) offer('Linux 用 install.sh を入手', '#linux a[href$="install.sh"]')
}
void recommend()
