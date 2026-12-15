import { expect, test } from 'bun:test'

test('WebKit 対策として全ボタンの文字を縦書きの内部要素に収める', async () => {
  const source = await Bun.file(new URL('../packages/ui/index.ts', import.meta.url)).text()
  const buttons = [...source.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs)]
  expect(buttons.length).toBeGreaterThan(0)
  for (const [, content] of buttons) expect(content).toMatch(/^<span>[^<]+<\/span>$/)
  const css = await Bun.file(new URL('../packages/ui/viewer.css', import.meta.url)).text()
  expect(css).toMatch(/\.himotoku button span\s*\{[^}]*writing-mode:\s*vertical-rl/)
  expect(css).not.toContain('horizontal-tb')
})
