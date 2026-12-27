import {expect,test} from 'bun:test'
import {changes} from '../scripts/release-notes.mjs'

test('リリースノートに利用者向けの本文を優先し、未指定時は件名を載せる',()=>{
  const log='feat: 更新\n\n変更点: 通信量を抑えました。\n変更点：通知を追加しました。\0fix(ui): 表示位置を修正\0fix: 表示位置を修正'
  expect(changes(log)).toBe('- 通信量を抑えました。\n- 通知を追加しました。\n- 表示位置を修正')
})

test('履歴中のコミット ID は本文に表示しない',()=>{
  for(const length of [40,64]){
    expect(changes('a'.repeat(length)+'\nfix: 操作を修正\n\0')).toBe('- 操作を修正')
  }
})
