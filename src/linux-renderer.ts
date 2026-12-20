export async function setupRenderer(setting:(enabled?:boolean)=>Promise<boolean>) {
  const enabled = await setting()
  const section = document.createElement('section')
  section.innerHTML = '<h3>描画</h3><label><input type="checkbox">軽量描画</label><small role="status"></small>'
  const input = section.querySelector('input')!
  const status = section.querySelector('small')!
  const hint = '表示が不安定なときにお試しください。次回起動時に反映します。'
  status.textContent = hint
  input.checked = enabled
  input.onchange = async()=>{
    input.disabled = true
    const choice = input.checked
    try {
      input.checked = await setting(choice)
      status.textContent = '保存しました。次回起動時に反映します。'
    } catch {
      input.checked = !choice
      status.textContent = '描画設定を保存できませんでした。'
    } finally {
      input.disabled = false
    }
  }
  document.querySelector('.settings-body .build-label')!.before(section)
}
