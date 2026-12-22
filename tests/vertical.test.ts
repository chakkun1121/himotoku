import { expect, test } from 'bun:test'

test('WebKit 対策として全ボタンの文字を縦書きの内部要素に収める', async () => {
  const source = await Bun.file(new URL('../packages/ui/index.ts', import.meta.url)).text()
  const buttons = [...source.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs)]
  expect(buttons.length).toBeGreaterThan(0)
  for (const [, content] of buttons) expect(content).toMatch(/^<span>[^<]+<\/span>$/)
  const css = await Bun.file(new URL('../packages/ui/viewer.css', import.meta.url)).text()
  expect(css).toMatch(/\.himotoku button span\s*\{[^}]*writing-mode:\s*vertical-rl/)
})

test('絵巻の進行率、画像情報、印刷用PDFだけを横書きにし、ページ番号は縦書きに戻す', async () => {
  const css = await Bun.file(new URL('../packages/ui/viewer.css', import.meta.url)).text()
  const source = await Bun.file(new URL('../packages/ui/index.ts', import.meta.url)).text()
  expect(source).toContain("status.classList.toggle('scroll-progress', view.isScroll)")
  expect(css).toMatch(/\.himotoku output\.scroll-progress\s*\{[^}]*writing-mode:\s*horizontal-tb;[^}]*white-space:\s*nowrap/)
  expect(css).toMatch(/\.himotoku \.image-details, \.himotoku \.image-details \*\s*\{[^}]*writing-mode:\s*horizontal-tb;/)
  expect(css).toContain('.himotoku dialog.printing-panel > div { writing-mode: horizontal-tb }')
  expect(css.match(/horizontal-tb/g)).toHaveLength(3)
})
