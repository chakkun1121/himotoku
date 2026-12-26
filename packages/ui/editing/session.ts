import { type BackendAdapter, type Viewport, type OpenedImage } from '../../core'
import { type Raster } from '../../core/raster'
import { type Edit, type Point, type Format } from '../../core/edit'
import { excludeTool } from '../exclude-tool'
import { mountRatioPicker } from '../ratio-picker'
import { type Handle } from '../crop-frame'
import { picking } from './pick'
import { seamTool } from '../seam-tool'
import { sync } from './load'
import { mountFormatPicker } from '../format-picker'
import { syncFormat } from './format'

export function createSession(
  root: HTMLElement,
  backend: BackendAdapter,
  draw: () => void,
  reset: () => void,
  viewport: () => Viewport | undefined,
  closeOthers: () => void,
  open: (load: (signal: AbortSignal) => Promise<OpenedImage>) => Promise<void>
) {
  class Session {
    readonly root = root
    readonly backend = backend
    readonly draw = draw
    readonly reset = reset
    readonly viewport = viewport
    readonly closeOthers = closeOthers
    readonly open = open
    readonly el = (name: string) => this.root.querySelector<HTMLElement>('.' + name)!
    readonly input = (name: string) => this.el(name) as HTMLInputElement
    readonly message = this.root.querySelector<HTMLElement>('[role=alert]')!
    opened!: OpenedImage
    image!: Raster
    edit!: Edit
    mode = ''
    order: number[] = []
    readonly exclude = excludeTool(this.root, this.draw)
    readonly ratio = mountRatioPicker(this.root)
    readonly canvas = this.root.querySelector('canvas')!
    resizing: { handle: Handle; start: Edit } | undefined
    selected: Edit | undefined
    corners: [Point, Point] | undefined
    first: Point | undefined
    last: Point | undefined
    grid = false
    format: Format = 'png'
    version = 0
    readonly panels = ['combine', 'adjustments', 'saving', 'remote', 'history']
    readonly close = () => {
      const highlighted = picking(this) && this.exclude.pages.size > 0
      this.el('open-panel').hidden = true
      this.panels.forEach((name) => {
        this.el(name + '-panel').hidden = true
      })
      if (highlighted) this.draw()
    }
    readonly calibration = this.input('calibration')
    measured: [Point, Point] | undefined
    scan = 0
    priorEdit: Edit | undefined
    checkpoint:
      | { image: Raster; edit: Edit; zoom: number; offset: number; top: number; calibration: string; status: string }
      | undefined
    before: { image: Raster; edit: Edit; zoom: number; offset: number; top: number } | undefined
    committing = false
    readonly dialog = this.el('alignDialog') as HTMLDialogElement
    readonly status = this.el('alignStatus')
    readonly stop = this.el('alignCancel') as HTMLButtonElement
    running: AbortController | undefined
    readonly plain = this.el('plain') as HTMLButtonElement
    pair: number | undefined
    readonly seam = seamTool(
      this.root,
      () => ({ image: this.image, edit: this.edit, v: this.viewport()! }),
      (next, area) => {
        this.image = next
        this.edit = area
        sync(this)
      },
      this.draw
    )
    readonly pickFormat = mountFormatPicker(this.root, !!this.backend.save, (value) => {
      this.format = value
      syncFormat(this)
    })
    readonly progress = (s: string) => {
      this.message.textContent = s
    }
    readonly printing = this.el('printing-panel') as HTMLDialogElement
    reversible = true
    readonly hasCompressionMode = () => this.format === 'jxl' || this.format === 'jp2' || this.format === 'j2k'
  }
  return new Session()
}

export type EditorSession = ReturnType<typeof createSession>
