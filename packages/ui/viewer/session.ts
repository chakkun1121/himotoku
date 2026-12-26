import { stop } from './zoom'
import { setupRecents, setupEditor, setupNavigation } from './tools'
import { type BackendAdapter, Viewport, type OpenedImage } from '../../core'
import { TilePainter } from '../tiles'
import { draw, resize } from './drawing'
import { imageError } from './status'
import { setupToolbar } from '../toolbar'
import { type Preview } from '../preview-cache'
import { imageDetails } from '../image-details'
import { open } from './open'
import { fullscreenMenu } from '../fullscreen-menu'
import { cancelTap } from './touch'
import { shortcutGuide } from '../shortcuts'

type Tap = { x: number; y: number; time: number; view: Viewport }

export function createSession(root: HTMLElement, backend: BackendAdapter, onOpen?: (name: string) => void) {
  class Session {
    readonly root = root
    readonly backend = backend
    readonly onOpen = onOpen
    readonly get = <T extends HTMLElement = HTMLElement>(s: string) => this.root.querySelector<T>(s)!
    readonly canvas = this.get<HTMLCanvasElement>('canvas')
    readonly preview = this.get<HTMLCanvasElement>('.preview')
    readonly ctx = this.canvas.getContext('2d')!
    readonly message = this.get('[role=alert]')
    readonly loading = this.get('.loading')
    readonly status = this.get('output')
    readonly credit = this.get<HTMLButtonElement>('.iiif-credit')
    readonly showProgress = this.get<HTMLInputElement>('.show-progress')
    readonly nav = this.get('nav')
    readonly options = this.get('.options')
    readonly threshold = this.get<HTMLInputElement>('.threshold')
    readonly painter = new TilePainter(draw.bind(null, this), (reason) => {
      this.message.textContent = imageError(reason, '画像の一部を読み込めませんでした')
    })
    readonly events = new AbortController()
    readonly signal = this.events.signal
    readonly toolbar = setupToolbar(this.nav, this.backend.windowControls, this.signal)
    view: Viewport | undefined
    cachedView: { tiles: Preview; previous?: Viewport; loaded: boolean } | undefined
    current: OpenedImage | undefined
    readonly details = imageDetails(this.root, this.backend)
    readonly infoButton = this.get<HTMLButtonElement>('.imageInfo')
    requested = 0
    readonly next = this.get<HTMLButtonElement>('.next')
    readonly prev = this.get<HTMLButtonElement>('.prev')
    animation = 0
    serial = 0
    cursor: { x: number; y: number } | undefined
    drag: { id: number; x: number; y: number; time: number } | undefined
    vx = 0
    vy = 0
    resumePrefetch = 0
    readonly recents = setupRecents(this)
    readonly editor = setupEditor(this)
    readonly navigatorUI = setupNavigation(this)
    readonly observer = new ResizeObserver(resize.bind(null, this))
    readonly clear = this.get<HTMLButtonElement>('.clear-cache')
    readonly settings = this.get('.settings')
    readonly preferApp = this.root.querySelector<HTMLInputElement>('.prefer-app')
    readonly editionLink = this.backend.appLink?.()
    readonly back = this.get('.options .back')
    readonly toggle = this.get('button.toggle')
    readonly closeMenu = fullscreenMenu(this.root, this.nav, this.signal, () => {
      stop(this)
      this.drag = undefined
      this.touches.clear()
      cancelTap(this)
      this.pinching = false
    })
    fullscreen = false
    previousTools = true
    opening: AbortController | undefined
    readonly address = this.root.querySelector<HTMLInputElement>('.address')!
    readonly handoff = this.get('.native-open')
    readonly remoteHandoff = this.get('.native-iiif')
    readonly unlisten = this.backend.onDrop?.(open.bind(null, this))
    motionFrame = 0
    motionTimer = 0
    lastMotion = -Infinity
    readonly capture = { capture: true, passive: false, signal: this.signal }
    gestureScale = 0
    readonly showKeys = shortcutGuide(this.root)
    readonly touches = new Map<number, { x: number; y: number }>()
    pinching = false
    down: Tap | undefined
    previousTap: Tap | undefined
    readonly apart = (a: Tap, e: PointerEvent) => Math.hypot(e.offsetX - a.x, e.offsetY - a.y)
  }
  return new Session()
}

export type ViewerSession = ReturnType<typeof createSession>
