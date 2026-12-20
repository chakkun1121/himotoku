const copy = document.querySelector('#copy')
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText('curl -fL https://github.com/chakkun1121/himotoku/releases/latest/download/install.sh -o install.sh && sh install.sh')
    copy.textContent = 'コピーしました'
  } catch { copy.textContent = 'コピーできませんでした' }
}

const statusText = document.querySelector('#beta-status')
const links = document.querySelector('#beta-links')
const platforms = {
  'linux-amd64.AppImage': 'Linux・amd64', 'linux-arm64.AppImage': 'Linux・arm64',
  'windows-x64-setup.exe': 'Windows・x64', 'windows-arm64-setup.exe': 'Windows・ARM64',
  'windows-x64.exe': 'Windows・x64 ポータブル', 'windows-arm64.exe': 'Windows・ARM64 ポータブル',
  'winget.zip': 'Windows・WinGet マニフェスト',
  'macos-universal.zip': 'Mac 共通版', 'android-arm64-debug.apk': 'Android・ARM64'
}
async function beta() {
  const repo = 'chakkun1121/himotoku'
  const result = await fetch('https://api.github.com/repos/'+repo+'/releases?per_page=100', {credentials:'omit'})
  if (!result.ok) throw Error()
  const release = (await result.json()).find(r => r.prerelease && !r.draft &&
    /^v\d+\.\d+\.\d+-beta\.\d+$/.test(r.tag_name))
  if (!release) {
    statusText.textContent = '現在、配布中のベータ版はありません。'
    return
  }
  for (const [suffix,label] of Object.entries(platforms)) {
    const file = 'himotoku-beta-'+release.tag_name+'-'+suffix
    if (!release.assets.some(a => a.name === file && a.state === 'uploaded')) continue
    const a = document.createElement('a')
    a.href = 'https://github.com/'+repo+'/releases/download/'+release.tag_name+'/'+file
    a.textContent = label
    links.append(a)
  }
  if (!links.childElementCount) throw Error()
  statusText.textContent = release.tag_name.replace("-beta.", "~beta.")
}
beta().catch(() => {statusText.textContent = 'ベータ版の公開状況を確認できませんでした。'})
