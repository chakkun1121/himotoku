import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const probe = new Function(
  'window',
  'document',
  'getComputedStyle',
  'return (' + readFileSync('tests/startup-menu.js', 'utf8') + ')',
)

test('起動テストは未描画・未接続・ボタンが隠れた状態では合格しない', () => {
  const element = (x: number) => ({
    hidden: false,
    onclick: null as null | (() => void),
    getBoundingClientRect: () => ({ width: 20, height: 20, left: x, top: 10 }),
    contains(other: unknown) {
      return this === other
    },
    click() {
      this.onclick?.()
    },
  })
  const open = element(10),
    close = element(30),
    file = element(50)
  const menu = { hidden: true, querySelector: (s: string) => (s === '.local-file' ? file : close) }
  let mounted = false,
    overlay = true
  const document = {
    querySelector: (s: string) => (mounted ? (s.endsWith('.open-panel') ? menu : open) : null),
    elementFromPoint: (x: number) => (x === 20 ? open : x === 40 ? close : overlay ? null : file),
  }
  const window = {}
  const check = () => probe(window, document, () => ({ visibility: 'visible' }))
  expect(check()).toBe('waiting for viewer')
  mounted = true
  expect(check()).toBe('waiting for open button')
  open.onclick = () => {
    menu.hidden = false
  }
  expect(check()).toBe('clicked open')
  expect(check()).toBe('waiting for menu controls')
  overlay = false
  // A click on a non-functional close button must not count as success.
  expect(check()).toBe('clicked close')
  expect(check()).toBe('waiting for cover to return')
  menu.hidden = true
  expect(check()).toBe('ok')
})
