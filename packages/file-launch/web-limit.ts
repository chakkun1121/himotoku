// Check file size before hashing, decoding, or populating the recent tile cache.
export const webLimitMiB=256
export const webLimitBytes=webLimitMiB*1024*1024

export class LargeWebImage extends Error {
  constructor(){
    super('Web 版では画像１枚（共有時は合計）につき '+webLimitMiB+' MiB まで開けます。大きな画像はアプリ版で開いてください。')
  }
}

export function showWebLimit(root:HTMLElement,error:LargeWebImage){
  const dialog=document.createElement('dialog')
  dialog.className='alignDialog install-prompt'
  dialog.setAttribute('aria-label','大きな画像を開くには')
  dialog.innerHTML=`<strong>大きな画像を開くには</strong><p></p>
    <a href="https://himotoku.chakkun1121.com/download/" target="_blank" rel="noopener noreferrer">アプリをダウンロード</a>
    <button autofocus><span>閉じる</span></button>`
  dialog.querySelector('p')!.textContent=error.message
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  root.append(dialog)
  dialog.showModal()
}
