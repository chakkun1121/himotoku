import { type EditorSession } from './session'

export function bindAvailability(state: EditorSession) {
  if (!state.backend.join) {
    const dialog = document.createElement('dialog')
    dialog.className = 'alignDialog install-prompt'
    dialog.setAttribute('aria-label', 'デスクトップ版のご案内')
    dialog.innerHTML = `<strong></strong><p>この機能はパソコンに「ひもとく」をインストールすると使えます。</p>
      <small>Linux・Windows・macOS 対応</small>
      <a href="https://himotoku.chakkun1121.com/download/" target="_blank" rel="noopener noreferrer">ダウンロードページへ</a>
      <button autofocus><span>閉じる</span></button>`
    state.root.append(dialog)
    dialog.querySelector('button')!.onclick = () => dialog.close()
    dialog.querySelector('a')!.onclick = (e) => {
      const port = (window as Window & { imagePicker?: MessagePort }).imagePicker
      if (port) {
        e.preventDefault()
        port.postMessage('downloads')
      }
    }
    for (const item of state.root.querySelectorAll<HTMLButtonElement>('.pc-only,.combine,.trim')) {
      const label = item.matches('.combine') ? '連結・重なり補正' : (item.dataset.prompt ?? item.textContent!.trim())
      item.classList.add('pc-only')
      item.setAttribute('aria-description', 'デスクトップ版のインストール案内を開きます')
      item.setAttribute('aria-haspopup', 'dialog')
      item.onclick = () => {
        dialog.querySelector('strong')!.textContent = label
        dialog.querySelector('p')!.textContent =
          label === 'ExifTool 連携'
            ? 'パソコンに「ひもとく」と ExifTool をインストールすると使えます。'
            : 'パソコンに「ひもとく」をインストールすると使えます。'
        dialog.showModal()
      }
    }
  }
}
