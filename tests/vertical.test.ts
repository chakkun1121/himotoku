import { expect, test } from 'bun:test'

test('WebKit 対策として全ボタンの文字を縦書きの内部要素に収める', async () => {
  const source = await Bun.file(new URL('../packages/ui/index.ts', import.meta.url)).text()
  const buttons = [...source.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs)]
  expect(buttons.length).toBeGreaterThan(0)
  for (const [, content] of buttons) expect(content).toMatch(/^<span>[^<]+<\/span>$/)
  const css = await Bun.file(new URL('../packages/ui/viewer.css', import.meta.url)).text()
  expect(css).toMatch(/\.himotoku button span\s*\{[^}]*writing-mode:\s*vertical-rl/)
})

test('絵巻の進行率、画像情報だけを横書きにし、ページ番号は縦書きに戻す', async () => {
  const css = await Bun.file(new URL('../packages/ui/viewer.css', import.meta.url)).text()
  const source = await Bun.file(new URL('../packages/ui/index.ts', import.meta.url)).text()
  expect(source).toContain("status.classList.toggle('scroll-progress', view.isScroll)")
  expect(css).toMatch(/\.himotoku output\.scroll-progress\s*\{[^}]*writing-mode:\s*horizontal-tb;[^}]*white-space:\s*nowrap/)
  expect(css).toMatch(/\.himotoku \.image-details, \.himotoku \.image-details \*\s*\{[^}]*writing-mode:\s*horizontal-tb;/)
  expect(css).toContain('.himotoku dialog.printing-panel > div { writing-mode: vertical-rl }')
  expect(css.match(/horizontal-tb/g)).toHaveLength(2)
})

test('印刷は衡山毛筆を使い、全角括弧には英数字用フォントを適用しない',async()=>{
  const css=await Bun.file(new URL('../packages/ui/viewer.css',import.meta.url)).text()
  expect(css).toMatch(/\.printing-panel > div\s*\{[^}]*font:[^;]*NotoUI, Kouzan, serif/)
  const covers=(family:string,code:number)=>{
    const face=css.split('@font-face').find(s=>s.includes(family)&&s.includes('unicode-range:'))!
    const ranges=face.match(/unicode-range: ([^;]+)/)![1]
    return ranges.split(',').some(range=>{
      const [start,end=start]=range.trim().slice(2).split('-').map(v=>parseInt(v,16))
      return start<=code&&code<=end
    })
  }
  for(const mark of '（）「」『』【】［］'){
    expect(covers('vertical-mark.woff',mark.charCodeAt(0))).toBe(true)
    expect(covers('noto-ui.woff2',mark.charCodeAt(0))).toBe(false)
  }
})
