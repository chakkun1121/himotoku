import { expect, test } from 'bun:test'
import { buildVersion } from '../scripts/version.mjs'

test('main の実行ごとにパッチだけを更新し、再実行は同じ版にする', () => {
  expect(buildVersion('0.1.1', 5, 5)).toBe('0.1.1')
  expect(buildVersion('0.1.1', 5, 6)).toBe('0.1.2')
  expect(buildVersion('0.1.1', 5, 6)).toBe('0.1.2')
  expect(buildVersion('1.0.0', 20, 20)).toBe('1.0.0')
  expect(() => buildVersion('1.0.0', 20, 19)).toThrow()
})
