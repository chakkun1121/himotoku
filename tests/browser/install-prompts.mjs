import assert from 'node:assert/strict'

export async function testInstallPrompts({click,shown,find}) {
  async function promptFor(selector,label) {
    await click(selector)
    await shown('.install-prompt')
    assert.equal(await find('.install-prompt strong').textContent(),label)
    assert.equal(await find('.install-prompt a').getAttribute('href'),'https://himotoku.chakkun1121.com/download/')
    await click('.install-prompt button')
  }
  await promptFor('.combine.pc-only','連結・重なり補正')
  await click('.editing')
  await click('.crop')
  await promptFor('.trim.pc-only','自動余白除去')
  await click('.cancelEdit')
  await click('.cancelEdit')
  await click('.saving')
  await click('.format')
  await promptFor('.format-picker .pc-only[value=tiff]','TIFF 保存')
  await promptFor('.format-picker .pc-only[value=btf]','BigTIFF 保存')
  await click('.format-picker header button')
  await click('.settings')
  await promptFor('.desktop-tools button:first-of-type','コマンドライン')
  await promptFor('.desktop-tools button:last-of-type','ExifTool 連携')
  await click('.options .back')
  console.log('OK  オフラインの LZW TIFF 読み込みとデスクトップ版の案内')
}
