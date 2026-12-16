import {
  createElement, type IconNode, X, Square, Copy, Minus, FolderOpen, ChevronLeft, ChevronRight,
  Maximize, Minimize, Scan, ChevronsRight, GalleryHorizontal, Pencil, Check, SlidersVertical, Save, Printer, Settings, Moon, Sun, CircleHelp
} from 'lucide'
import type { BackendAdapter } from '../core'

const icons = {
  fullscreen: Maximize, open: FolderOpen, next: ChevronLeft, prev: ChevronRight, reset: Scan, combine: GalleryHorizontal,
  confirmEdit: Check, saveEdit: Save, cancelEdit: X, editing: Pencil, adjustments: SlidersVertical, saving: Save, printing: Printer, remote: null, settings: Settings, theme: Moon,
  help: CircleHelp, close: X, maximize: Square, minimize: Minus
}

export function setupToolbar(nav: HTMLElement, controls: BackendAdapter['windowControls'], signal: AbortSignal) {
  const button = (key: keyof typeof icons) => nav.querySelector<HTMLButtonElement>('.'+key)!
  const handle = nav.querySelector<HTMLElement>('.window-grip')!
  const hint = nav.querySelector<HTMLElement>('.tool-hint')!
  function icon(key: keyof typeof icons, glyph: IconNode | null, label?: string) {
    const item = button(key)
    const text = item.querySelector('span')!
    if (label) text.textContent = label
    item.setAttribute('aria-label', text.textContent!)
    if (!glyph) {
      const logo = new Image(22, 19)
      logo.src = import.meta.env.BASE_URL + 'iiif-logo.png'
      logo.alt = ''
      logo.draggable = false
      item.prepend(logo)
      return
    }
    item.querySelector('svg')?.remove()
    item.prepend(createElement(glyph, { width: 19, height: 19, 'stroke-width': 1.7, 'aria-hidden': 'true' }))
    if (item.matches(':hover, :focus-visible')) hint.textContent = text.textContent
  }
  for (const key of Object.keys(icons) as (keyof typeof icons)[]) {
    icon(key, icons[key])
    const item = button(key)
    function show() {
      const rect = item.getBoundingClientRect()
      hint.textContent = item.getAttribute('aria-label')
      hint.hidden = false
      hint.style.top = Math.max(4, Math.min(nav.clientHeight - hint.offsetHeight - 4,
        rect.top - nav.getBoundingClientRect().top + (rect.height - hint.offsetHeight)/2)) + 'px'
    }
    item.onmouseenter = show
    item.onfocus = () => { if (item.matches(':focus-visible')) show() }
    item.onmouseleave = item.onblur = () => { hint.hidden = true }
  }
  nav.addEventListener('click', () => { hint.hidden = true })
  nav.querySelector('.actions')!.addEventListener('scroll', () => { hint.hidden = true })
  if (controls) {
    nav.querySelector<HTMLElement>('.window-controls')!.hidden = false
    handle.hidden = false
    const maximize = () => controls.toggleMaximize().catch(console.error)
    button('close').onclick = () => controls.close().catch(console.error)
    button('minimize').onclick = () => controls.minimize().catch(console.error)
    button('maximize').onclick = maximize
    // Include the empty rail around the filename, but leave the buttons and scrollbar alone.
    nav.addEventListener('mousedown', e => {
      if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest('button')) return
      if (e.target !== nav && e.target !== handle) return
      e.preventDefault()
      if (e.detail === 2) void maximize()
      else void controls.startDragging().catch(console.error)
    }, { signal })
    let last: boolean | undefined
    async function update() {
      const full = await controls!.isMaximized()
      if (signal.aborted || last === full) return
      last = full
      icon('maximize', full ? Copy : Square, full ? '元に戻す' : '最大化')
    }
    window.addEventListener('resize', update, { signal })
    void update()
  }
  return {
    fullscreen(active:boolean) {
      icon('fullscreen',active?Minimize:Maximize,active?'全画面を解除':'全画面表示')
      button('fullscreen').setAttribute('aria-pressed',String(active))
    },
    picture(name: string, scroll: boolean) {
      handle.textContent = name
      handle.title = name
      icon('reset', scroll ? ChevronsRight : Scan, scroll ? '巻頭へ' : '全体表示')
    },
    theme(night: boolean) { icon('theme', night ? Sun : Moon, night ? '和紙' : '夜咄') }
  }
}
