import './release-info.js'

const copy = document.querySelector('#copy')
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText('curl -fL https://github.com/chakkun1121/himotoku/releases/latest/download/install.sh -o install.sh && sh install.sh')
    copy.textContent = 'コピーしました'
  } catch { copy.textContent = 'コピーできませんでした' }
}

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
