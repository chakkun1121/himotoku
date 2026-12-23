import { launchApp, offerApp, prefersApp, setPreferredApp } from './app-dialog'
import { openIIIF } from './iiif'
import { iiifCredit } from '../core/iiif'
import { LargeWebImage, showWebLimit } from '../file-launch/web-limit'
import {readTiles, clearTiles, type Preview} from './preview-cache'
import { shortcutGuide, shortcutKey } from './shortcuts'
import { fullscreenMenu } from './fullscreen-menu'
import { imageDetails } from './image-details'
import { recent } from './recent'
import { sizeCanvas } from './canvas'
import { navigation } from './navigation'
import { createEditor } from './editor'
import { editTools, editDrawers } from './editor-view'
import { textBox } from './controls'
import { TilePainter } from './tiles'
import { inertia, Viewport, type BackendAdapter, type OpenedImage } from '../core'
import { setupToolbar } from './toolbar'
import './viewer.css'

export function mount(root: HTMLElement, backend: BackendAdapter, onOpen?: (name: string) => void) {
  root.classList.add('himotoku')
  root.innerHTML = `
    <canvas aria-label="絵巻物"></canvas>
    <canvas class="preview" hidden aria-hidden="true"></canvas>
    <div class="navigation" hidden>
      <div class="minimap" tabindex="0" role="slider" aria-label="絵巻のミニマップ" hidden><div class="map-image"><canvas></canvas><i></i></div></div>
      <div class="scrollbar" tabindex="0" role="slider" aria-label="絵巻のスクロールバー" hidden><i></i></div>
    </div>
    <section class="cover">
      <div class="title-block">
      <h1>ひもとく</h1>
      <button class="open"><span>開く</span></button>
      <small>ここに画像をドロップ</small>
      </div>
      <div class="recent-preview" aria-label="最近開いた画像" hidden></div>
    </section>
    <small class="build-label"></small>
    <div class="tools">
    <button class="toggle" aria-expanded="true" aria-label="道具を隠す"><span>&gt;</span></button>
    <nav aria-label="道具">
      <div class="window-controls" hidden>
        <button class="close"><span>閉じる</span></button>
        <button class="maximize"><span>最大化</span></button>
        <button class="minimize"><span>最小化</span></button>
      </div>
      <div class="actions">
      <button class="open"><span>開く</span></button>
      <button class="fullscreen" aria-pressed="false"><span>全画面表示</span></button>
      <button class="next" hidden><span>次へ</span></button>
      <button class="prev" hidden><span>前へ</span></button>
      <button class="reset"><span>巻頭へ</span></button>
      <button class="imageInfo"><span>画像情報</span></button>
      ${editTools}
      <button class="settings" aria-expanded="false"><span>設定</span></button>
      <button class="theme"><span>夜咄</span></button>
      <button class="help" aria-keyshortcuts="F1"><span>手引き</span></button>
      </div>
      <div class="window-grip" hidden>ひもとく</div>
      <div class="tool-hint" aria-hidden="true" hidden></div>
    </nav>
    </div>
    ${editDrawers}
    <section class="options" aria-label="設定" hidden>
      <header><button class="back"><span>戻る</span></button><h2>設定</h2></header>
      <div class="settings-body">
        <section>
          <h3>絵巻の表示</h3>
          <label><input type="checkbox" class="show-progress">左下の進行率</label>
          <label><input type="checkbox" class="show-minimap">ミニマップ</label>
          <label><input type="checkbox" class="show-scrollbar">スクロールバー</label>
          <small>絵巻物モードのときに表示します。</small>
        </section>
        <section>
          <h3>絵巻の判定</h3>
          <div>${textBox('threshold','横幅と高さの比','decimal',8)}
          <button class="apply"><span>適用</span></button></div>
        </section>
        <section><h3>操作</h3>
          ${backend.appLink?'<label><input type="checkbox" class="prefer-app">IIIF リンクをアプリで開く</label>':''}
          <button class="shortcuts" aria-keyshortcuts="?"><span>ショートカット一覧</span></button></section>
        <section>
          <h3>画像キャッシュ</h3>
          <button class="clear-cache"><span>画像キャッシュを消去</span></button>
          <small class="cache-status" role="status">履歴とサムネイルは残ります。</small>
        </section>
        ${backend.join?'':`<section class="desktop-tools">
          <h3>デスクトップ版の機能</h3>
          <button class="pc-only"><span>コマンドライン</span></button>
          <button class="pc-only"><span>ExifTool 連携</span></button>
        </section>`}
        <small class="build-label"></small>
      </div>
    </section>
    <div class="loading" role="status" hidden></div>
    <output></output>
    <button class="iiif-credit" aria-haspopup="dialog" hidden><span>出典</span></button>
    <div role="alert"></div>`
  const get = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!
  for (const label of root.querySelectorAll('.build-label'))
    label.textContent = import.meta.env.HIMOTOKU_VERSION
  const canvas = get<HTMLCanvasElement>('canvas')
  const preview = get<HTMLCanvasElement>('.preview')
  const ctx = canvas.getContext('2d')!
  const message = get('[role=alert]')
  const loading = get('.loading')
  const status = get('output')
  const credit=get<HTMLButtonElement>('.iiif-credit')
  function updateCredit(item:OpenedImage){
    credit.hidden=!item.url
    credit.replaceChildren()
    credit.title=''
    if(!item.url)return
    const {title,source}=iiifCredit(item.metadata,item.url)
    const short=source.replace(/^国立国会図書館 National Diet Library, JAPAN$/,'国立国会図書館')
    credit.title=[title,source,'画像情報を表示'].filter(Boolean).join('　')
    credit.setAttribute('aria-label','出典　'+credit.title)
    for(const label of [title,'出典　'+short].filter(Boolean)){
      const span=document.createElement('span')
      span.textContent=label
      credit.append(span)
    }
  }
  const showProgress=get<HTMLInputElement>('.show-progress')
  showProgress.checked=localStorage.getItem('himotoku:progress')!=='0'
  function syncStatus(){
    status.hidden=fullscreen || (!!view?.isScroll && !showProgress.checked)
  }
  showProgress.onchange=()=>{
    localStorage.setItem('himotoku:progress',showProgress.checked?'1':'0')
    syncStatus()
  }
  const nav = get('nav')
  const options = get('.options')
  const threshold = get<HTMLInputElement>('.threshold')
  threshold.value = localStorage.getItem('himotoku:threshold') || '8'
  function imageError(reason:unknown,fallback:string){
    const detail=reason instanceof Error?reason.message:reason
    return typeof detail==='string' && (detail.startsWith('画像の展開に必要な') || detail.includes('メモリが足りません') || detail.startsWith('JPEG XL') || detail.startsWith('JPEG 2000') || detail.startsWith('この JPEG 2000'))?detail:fallback
  }
  const painter = new TilePainter(draw, reason => { message.textContent = imageError(reason,'画像の一部を読み込めませんでした') })
  const events = new AbortController()
  const { signal } = events
  const toolbar = setupToolbar(nav, backend.windowControls, signal)
  let view: Viewport | undefined
  let cachedView:{tiles:Preview, previous?:Viewport, loaded:boolean}|undefined
  function releasePreview(){
    if(!cachedView)return
    if(!cachedView.loaded)view=cachedView.previous
    if(!cachedView.loaded)cachedView.tiles.close()
    cachedView=undefined
    root.classList.remove('cached-loading')
    loading.hidden=true
  }
  signal.addEventListener('abort',releasePreview)
  let current: OpenedImage | undefined
  const details = imageDetails(root, backend)
  const infoButton = get<HTMLButtonElement>('.imageInfo')
  credit.onclick = infoButton.onclick = () => {
    if (!current) return
    stop()
    details.show(current, editor.image)
  }
  let requested = 0
  const next = get<HTMLButtonElement>('.next')
  const prev = get<HTMLButtonElement>('.prev')
  let animation = 0, serial = 0
  let cursor: { x: number, y: number } | undefined
  let drag: { id: number, x: number, y: number, time: number } | undefined
  let vx = 0, vy = 0

  let resumePrefetch=0
  if (backend.tileBudget) {
    let revision=0
    const refresh = async () => {
      if (!current || document.hidden || signal.aborted || performance.now()<resumePrefetch) return
      const check=++revision
      const budget = await backend.tileBudget!().catch(()=>0)
      if (check===revision && performance.now()>=resumePrefetch && !signal.aborted && !document.hidden && painter.setBudget(budget)) draw()
    }
    const timer = window.setInterval(refresh,1000)
    signal.addEventListener('abort',()=>clearInterval(timer))
    document.addEventListener('visibilitychange',refresh,{signal})
    root.addEventListener('picture-loaded',refresh,{signal})
  }
  const recents=recent(root,backend,open,closeOptions,signal,()=>{
    const ready=current?.image.remote ? painter.remote.ready : painter.ready
    return ready ? view : undefined
  },low=>{
    if(current?.image.digest!==low.digest)return low.close()
    painter.setPreview(low)
    draw()
  })
  const editor = createEditor(root,backend,()=>{navigatorUI.invalidate();draw()},reset,()=>view,()=>{
    stop()
    closeOptions()
  },open)
  const navigatorUI=navigation(root,draw,resize,stop,(context,v,p)=>editor.paint(context,v,p,true))
  function trim() {
    if (!document.hidden && current) {
      resumePrefetch=performance.now()+10000
      painter.trim()
      navigatorUI.trim()
      return
    }
    painter.clear()
    navigatorUI.clear()
    if(!document.hidden) draw()
  }
  window.addEventListener('himotoku-trim',trim,{signal})
  window.addEventListener('himotoku-iiif-trim',trim,{signal})
  document.addEventListener('visibilitychange',()=>{if(document.hidden) trim(); else resize()},{signal})
  function draw() {
    if (!view || document.hidden) return
    if(cachedView && !cachedView.loaded){navigatorUI.hideHold();return cachedView.tiles.draw(ctx,view,draw)}
    if(!current)return
    editor.paint(ctx,view,painter)
    if(cachedView){
      if(!painter.ready && !message.textContent)return
      releasePreview()
    }
    recents.painted()
    navigatorUI.draw(view,ctx,editor.image,editor.edit,painter)
    const count = current.gallery?.names.length ?? 0
    const text = view.isScroll ? (view.progress * 100).toFixed(1) + '%'
      : count > 1 ? `${(current.position ?? 0) + 1}／${count}` : ''
    if (status.textContent!==text) status.textContent=text
  }
  function resize() {
    // Ignore zero-sized intermediate layouts during rotation or split-screen.
    if (root.clientWidth<=nav.offsetWidth || !root.clientHeight) return
    const editorWidth=get('.adjustments-panel').offsetWidth || (root.classList.contains('edit-mode') ? get('.saving-panel').offsetWidth : 0)
    const w = Math.max(1,root.clientWidth-nav.offsetWidth-editorWidth)
    root.style.setProperty('--edit-width',editorWidth+'px')
    const h = root.clientHeight-navigatorUI.layout(view,w)
    if (h<=0) return
    canvas.style.width=w+'px'
    canvas.style.height=h+'px'
    root.style.setProperty('--tool-width',nav.offsetWidth+'px')
    root.style.setProperty('--dock-height',root.clientHeight-h+'px')
    const pixels=/Android|iPhone|iPad/.test(navigator.userAgent)?2400000:current?.image.remote?4000000:8400000
    const ratio=Math.min(devicePixelRatio,Math.sqrt(pixels/(w*h)))
    const width=Math.max(1,Math.round(w*ratio)), height=Math.max(1,Math.round(h*ratio))
    if (canvas.width!==width || canvas.height!==height) {
      painter.remote.beforeResize()
      sizeCanvas(canvas,width,height)
    }
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    if (view) view.resize(w, h)
    draw()
  }
  canvas.addEventListener('contextrestored',()=>{
    painter.remote.invalidate()
    resize()
  },{signal})
  const observer = new ResizeObserver(resize)
  observer.observe(root)
  // Insets can change without resizing the viewport, e.g. when a system bar appears.
  observer.observe(get('.adjustments-panel'),{box:'border-box'})
  observer.observe(get('.saving-panel'),{box:'border-box'})
  observer.observe(nav, { box: 'border-box' })
  observer.observe(get('.navigation'), { box: 'border-box' })
  function stop() {
    cancelAnimationFrame(animation)
    canvas.classList.remove('tap-zoom')
  }
  function tapZoom(x:number,y:number){
    if(!view)return
    stop()
    const v=view
    const {width,height,zoom,offset,top}=v
    const target=Object.assign(new Viewport(width,height,v.aspect,v.threshold),{zoom,offset,top})
    target.doubleTap({x,y})
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    const start=performance.now()
    function tick(now:number){
      if(v!==view || v.width!==width || v.height!==height || signal.aborted)return stop()
      const t=reduced?1:Math.min(1,Math.max(0,(now-start)/220))
      const smooth=1-(1-t)**3
      // Interpolate from fixed endpoints so rounding never accumulates.
      const mix=(a:number,b:number)=>t===1?b:a+(b-a)*smooth
      v.zoom=mix(zoom,target.zoom)
      v.offset=mix(offset,target.offset)
      v.top=mix(top,target.top)
      v.move(0)
      if(t<1){
        drawMotion()
        animation=requestAnimationFrame(tick)
      }else{
        canvas.classList.remove('tap-zoom')
        draw()
      }
    }
    canvas.classList.add('tap-zoom')
    tick(start)
  }
  function reset(initialProgress=0) {
    if(cachedView && !cachedView.loaded){
      view=new Viewport(root.clientWidth,root.clientHeight,cachedView.tiles.width/cachedView.tiles.height,Number(threshold.value)||8)
      resize()
      return
    }
    if (!current) return
    const picture = editor.image
    stop()
    if(!cachedView || !view) view = new Viewport(root.clientWidth, root.clientHeight, editor.edit.w / editor.edit.h, picture.layers || picture.remote ? 0 : Number(localStorage.getItem('himotoku:threshold')) || 8)
    if(initialProgress)view.move(initialProgress*view.range)
    const count = current.gallery?.names.length ?? 0
    status.classList.toggle('scroll-progress', view.isScroll)
    syncStatus()
    next.hidden = prev.hidden = view.isScroll || count < 2
    next.disabled = current.position === count - 1
    prev.disabled = current.position === 0
    toolbar.picture(current.name, view.isScroll)
    resize()
  }
  const clear=get<HTMLButtonElement>('.clear-cache')
  clear.onclick=async()=>{
    clear.disabled=true
    const note=get('.cache-status')
    note.textContent='消去中'
    try {
      await Promise.all([clearTiles(),backend.clearImageCache?.()])
      note.textContent='消去しました。履歴とサムネイルは残ります。'
    }catch{note.textContent='一部のキャッシュを消去できませんでした。'}
    finally{clear.disabled=false}
  }
  const settings = get('.settings')
  const preferApp=root.querySelector<HTMLInputElement>('.prefer-app')
  const editionLink=backend.appLink?.()
  if(preferApp&&editionLink)preferApp.onchange=()=>setPreferredApp(editionLink,preferApp.checked)
  const back = get('.options .back')
  function settingsPage(show: boolean) {
    if (show === !options.hidden) return
    stop()
    editor.close()
    message.textContent = ''
    options.hidden = !show
    root.classList.toggle('settings-page',show)
    settings.setAttribute('aria-expanded',String(show))
    backend.settingsPage?.(show)
    if (show) {
      if(preferApp&&editionLink)preferApp.checked=prefersApp(editionLink)
      threshold.value = localStorage.getItem('himotoku:threshold') || '8'
      get('.settings-body').scrollLeft = 0
      back.focus({preventScroll:true})
    } else settings.focus({preventScroll:true})
  }
  function closeOptions() {
    editor.close()
    if (options.hidden) return
    settingsPage(false)
    if (backend.browserHistory && history.state?.himotokuSettings) history.back()
  }
  back.onclick = closeOptions
  settings.onclick = () => {
    if (backend.browserHistory) history.pushState({himotokuSettings:true}, '', '#settings')
    settingsPage(true)
  }
  window.addEventListener('himotoku-close-settings', closeOptions, {signal})
  if (backend.browserHistory) {
    window.addEventListener('popstate', () => settingsPage(!!history.state?.himotokuSettings), {signal})
    if (history.state?.himotokuSettings) settingsPage(true)
  }
  get('.settings-body').onwheel = e => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    e.preventDefault()
    get('.settings-body').scrollLeft -= e.deltaY * (e.deltaMode === 1 ? 16 : 1)
  }
  get('.apply').onclick = () => {
    const value = Number(threshold.value)
    if (!Number.isFinite(value) || value <= 0) { message.textContent = '正の数を入力してください'; return }
    const changeMode = view && !editor.image.layers && !editor.image.remote &&
      view.isScroll !== (view.aspect >= value)
    localStorage.setItem('himotoku:threshold', String(value))
    message.textContent = ''
    if (changeMode) reset()
    closeOptions()
  }
  for(const panel of root.querySelectorAll<HTMLElement>('.drawer'))panel.onwheel=e=>{
    if(e.ctrlKey||e.metaKey||panel.scrollWidth<=panel.clientWidth||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return
    e.preventDefault()
    panel.scrollLeft-=e.deltaY*(e.deltaMode===1?16:1)
  }
  const toggle = get('button.toggle')
  function setTools(visible: boolean) {
    if (nav.hidden === !visible) return
    nav.hidden = !visible
    get('.tools').classList.toggle('collapsed', !visible)
    toggle.setAttribute('aria-expanded', String(visible))
    toggle.setAttribute('aria-label', visible ? '道具を隠す' : '道具を表示')
    resize()
    if (!visible) {
      closeOptions()
    }
  }
  toggle.onclick = () => setTools(toggle.getAttribute('aria-expanded') !== 'true')
  const closeMenu=fullscreenMenu(root,nav,signal,()=>{
    stop()
    drag=undefined
    touches.clear()
    cancelTap()
    pinching=false
  })
  let fullscreen=false
  let previousTools=true
  function syncFullscreen(active:boolean) {
    if(active===fullscreen || signal.aborted)return
    fullscreen=active
    closeMenu()
    root.classList.toggle('immersive',active)
    get('.tools').hidden=active
    syncStatus()
    root.classList.toggle('touch-fullscreen', active && !backend.windowControls && navigator.maxTouchPoints > 0)
    toolbar.fullscreen(active)
    if(active)previousTools=!nav.hidden
    setTools(active?false:previousTools)
    resize()
  }
  async function switchFullscreen() {
    const active=!fullscreen
    try {
      if(backend.windowControls) await backend.windowControls.setFullscreen(active)
      else if(backend.setFullscreen) await backend.setFullscreen(active)
      else if(active) await root.requestFullscreen()
      else await document.exitFullscreen()
      syncFullscreen(active)
    } catch {message.textContent='全画面表示を切り替えられませんでした'}
  }
  get('.fullscreen').onclick=switchFullscreen
  if(backend.windowControls) {
    const win=backend.windowControls
    window.addEventListener('resize',()=>{void win.isFullscreen().then(syncFullscreen).catch(console.error)},{signal})
  } else {
    document.addEventListener('fullscreenchange',()=>syncFullscreen(!!document.fullscreenElement),{signal})
    window.addEventListener('himotoku-exit-fullscreen',()=>syncFullscreen(false),{signal})
  }

  let opening:AbortController|undefined
  async function open(load: (signal:AbortSignal) => Promise<OpenedImage | undefined>) {
    opening?.abort()
    if(cachedView){releasePreview();resize()}
    opening=new AbortController()
    const request = ++serial
    let accepting=true, completed=false
    preview.hidden=true
    backend.cached=digest=>{
      void readTiles(digest).then(tiles=>{
        if(!tiles)return
        if(request!==serial || signal.aborted || cachedView || root.classList.contains('edit-mode'))return tiles.close()
        // TIFF and warm native opens can return dimensions before the first
        // viewport has rendered. Keep the user's existing view in that case.
        if(!accepting){
          if(!completed || current?.image.digest!==digest || !current.image.tile)return tiles.close()
          painter.setPreview(tiles)
          if(painter.ready || message.textContent)return
          cachedView={tiles,loaded:true}
          root.classList.add('cached-loading')
          loading.hidden=false
          loading.textContent='読み込み中'
          draw()
          return
        }
        stop()
        closeOptions()
        preview.hidden=true
        get('.cover').hidden=true
        cachedView={tiles,previous:view,loaded:false}
        root.classList.add('cached-loading')
        loading.hidden=false
        loading.textContent='読み込み中'
        reset()
      }).catch(console.warn)
    }
    backend.preview=packet=>{
      if(cachedView)return
      if(!accepting || request!==serial || signal.aborted)return
      const [width,height,y]=new Uint32Array(packet,0,3)
      if(!y) {
        preview.width=width
        preview.height=height
        preview.hidden=false
        get('.cover').hidden=true
      }
      const pixels=new Uint8ClampedArray(packet,12)
      preview.getContext('2d')!.putImageData(new ImageData(pixels,width),0,y)
    }
    message.textContent = ''
    loading.textContent = '読み込み中'
    backend.progress = percent => {
      if (request === serial) loading.textContent = percent === 100 ? (cachedView?'読み込み中':'描画中') : '読み込み中　'+percent+'％'
    }
    const busy = window.setTimeout(() => { if (request === serial) loading.hidden = false }, 160)
    try {
      const result = await load(opening.signal)
      if (request === serial) message.textContent = ''
      if (!result || signal.aborted || serial !== request) { result?.image.dispose?.(); return }
      accepting=false
      details.close()
      const navigating = result.gallery !== undefined && result.gallery === current?.gallery
      recents.discardPending()
      current?.image.dispose?.()
      painter.clear()
      painter.setPreview()
      navigatorUI.clear()
      current = result
      updateCredit(result)
      address.value=result.url??''
      root.dispatchEvent(new Event('picture-loaded'))
      editor.load(result)
      completed=true
      finishPreview(result)
      requested = result.position ?? 0
      get('.cover').hidden = true
      closeOptions()
      root.classList.add('reading')
      reset(result.initialProgress)
      recents.remember(result)
      onOpen?.(result.name)
      if (!navigating) void backend.fitWindow?.(result.image.naturalWidth, result.image.naturalHeight).catch(console.error)
    } catch (e) {
      if (request !== serial || signal.aborted) return
      if(e instanceof LargeWebImage)return showWebLimit(root,e)
      console.error(e)
      message.textContent = imageError(e,'画像を読み込めませんでした')
    }
    finally {
      accepting=false
      clearTimeout(busy)
      if (request === serial) {
        finishPreview()
        loading.hidden = !cachedView
        preview.hidden = true
        preview.width=1
        if (!current) get('.cover').hidden=false
      }
    }
  }
  function finishPreview(result?:OpenedImage){
    if(!cachedView || cachedView.loaded)return
    const {width,height}=cachedView.tiles
    if(result && result.image.digest===cachedView.tiles.digest && result.image.naturalWidth===width && result.image.naturalHeight===height){
      cachedView.loaded=true
      painter.setPreview(cachedView.tiles)
    }
    else {releasePreview();resize()}
  }
  function step(direction: 1 | -1) {
    if (!view) return
    stop()
    if (view.isScroll) {
      view.move(direction * view.width * .65)
      draw()
      return
    }
    if (cachedView || root.classList.contains('edit-mode')) return
    const gallery = current?.gallery
    const target = requested + direction
    if (!gallery || target < 0 || target >= gallery.names.length) return
    requested = target
    void open(() => gallery.at(target))
  }
  next.onclick = () => step(1)
  prev.onclick = () => step(-1)
  const address=root.querySelector<HTMLInputElement>('.address')!
  const handoff=get('.native-open'), remoteHandoff=get('.native-iiif')
  handoff.hidden=remoteHandoff.hidden=!backend.appLink
  function handOff(source?:string){
    try{
      const link=backend.appLink?.(source)
      if(link)launchApp(link)
    }catch{message.textContent='画像のアドレスが不正です'}
  }
  handoff.onclick=()=>handOff(current?.url??(!current?address.value.trim():undefined))
  remoteHandoff.onclick=()=>handOff(address.value.trim()||current?.url)
  backend.listenIIIF?.(source=>{
    address.value=source
    const openWeb=()=>void open(abort=>openIIIF(source,abort))
    if(source&&backend.appLink){
      try{return offerApp(root,backend.appLink(source),signal,openWeb)}catch{/* open reports invalid URLs */}
    }
    openWeb()
  },signal)
  const unlisten = backend.onDrop?.(open)
  if (backend.launchImage) void open(backend.launchImage.bind(backend))
  root.querySelectorAll<HTMLButtonElement>('.open').forEach(b => b.onclick = () => {
    const show=get('.open-panel').hidden
    closeOptions()
    get('.open-panel').hidden=!show
  })
  get('.local-file').onclick=()=>{closeOptions();void open(()=>backend.open())}
  get('.reset').onclick = () => reset()
  function fit() {
    stop()
    view?.fit()
    if(!root.classList.contains('edit-mode'))closeOptions()
    draw()
  }
  get('.theme').onclick = () => {
    toolbar.theme(root.classList.toggle('night'))
  }
  async function openHelp() {
    try {
      if (backend.openHelp) await backend.openHelp()
      else window.open('/help/', '_blank', 'noopener')
    } catch { message.textContent='ブラウザーで himotoku.chakkun1121.com/help/ を開いてください' }
  }
  get('.help').onclick = openHelp
  root.ondragover = e => e.preventDefault()
  root.ondrop = e => {
    e.preventDefault()
    const files = Array.from(e.dataTransfer?.files ?? [])
    if (files.length) void open(() => backend.open(files))
  }
  function zoom(factor: number) {
    if (!view) return
    view.scale(factor, cursor?.x ?? view.width / 2, cursor?.y ?? view.height / 2)
  }
  // Keep input and inertia in real time, even if a large IIIF canvas takes
  // longer to composite than the interval between successive input events.
  let motionFrame=0, motionTimer=0, lastMotion=-Infinity
  function drawMotion() {
    const image=current?.image
    // Native tiles cross the IPC boundary. Accumulate every input delta, but
    // only request tiles for the final position of each display frame.
    const native=image?.source || image?.layers?.[0]?.image.source
    if (!native && !image?.remote) return draw()
    if (motionFrame || motionTimer || document.hidden) return
    function render(now:number) {
      motionFrame=0
      if (document.hidden || signal.aborted) return
      lastMotion=now
      draw()
    }
    // A pending timeout sleeps between frames instead of waking WebKit on
    // every refresh. The last delta is rendered even when input has stopped.
    const interval=image?.remote ? (canvas.width*canvas.height>3000000 ? 60 : 1000/30) : 0
    const wait=interval-(performance.now()-lastMotion)
    if (wait<=0) motionFrame=requestAnimationFrame(render)
    else motionTimer=window.setTimeout(()=>{
      motionTimer=0
      if (!document.hidden) motionFrame=requestAnimationFrame(render)
    },wait)
  }
  // Chromium exposes trackpad pinch as Ctrl+wheel, including over controls.
  const capture = { capture:true, passive:false, signal }
  window.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) e.preventDefault()
  }, capture)
  function pinchAt(factor:number, x:number, y:number) {
    if (!view || pinching || document.hidden || !Number.isFinite(factor) || factor<=0 ||
        !Number.isFinite(x) || !Number.isFinite(y) || document.elementFromPoint(x,y)!==canvas) return
    const rect = canvas.getBoundingClientRect()
    cursor = { x:x-rect.left, y:y-rect.top }
    stop()
    zoom(factor)
    drawMotion()
  }
  window.addEventListener('himotoku-pinch', e => {
    const detail = (e as CustomEvent).detail
    if (Array.isArray(detail)) pinchAt(detail[0], detail[1], detail[2])
  }, { signal })
  // WebKit GestureEvent.scale is relative to gesturestart. Touchscreens
  // already use the two-pointer handler below.
  let gestureScale = 0
  for (const name of ['gesturestart','gesturechange','gestureend']) {
    window.addEventListener(name, event => {
      event.preventDefault()
      const e = event as MouseEvent & { scale:number }
      if (name==='gesturestart') gestureScale = e.target===canvas ? 1 : 0
      else if (name==='gestureend') gestureScale = 0
      else if (gestureScale && e.scale>0 && Number.isFinite(e.scale)) {
        pinchAt(e.scale/gestureScale, e.clientX, e.clientY)
        gestureScale = e.scale
      }
    }, capture)
  }
  canvas.onwheel = e => {
    e.preventDefault()
    if (!view) return
    stop()
    cursor = { x: e.offsetX, y: e.offsetY }
    const {offset,top,zoom:oldZoom}=view
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.width : 1
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY)
    // Some WebViews convert Shift + wheel to horizontal deltas.
    if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const distance = e.deltaMode === 2 ? view.height : unit
      view.move(0, -(e.deltaY || e.deltaX) * distance)
    } else if (e.ctrlKey || e.metaKey || (!view.isScroll && !horizontal)) zoom(Math.exp(-e.deltaY * unit / 500))
    else view.move((horizontal ? -e.deltaX : e.deltaY) * unit)
    if (offset!==view.offset || top!==view.top || oldZoom!==view.zoom) drawMotion()
  }
  const showKeys=shortcutGuide(root)
  get('.shortcuts').onclick=showKeys
  window.addEventListener('keydown', e => {
    if (root.querySelector('dialog[open]')) return
    const key=shortcutKey(e)
    if(!key)return
    const once=(action:()=>void)=>{
      e.preventDefault()
      if(!e.repeat){stop();action()}
    }
    const click=(name:string)=>get('.'+name).click()
    if(key==='F1')return once(openHelp)
    if(key==='?'||key==='Ctrl+/')return once(showKeys)
    if(cachedView && key==='Ctrl+,'){e.preventDefault();return}
    if(!options.hidden){
      if(key==='Escape'||key==='Ctrl+,')once(closeOptions)
      return
    }
    const editing=root.classList.contains('edit-mode')
    if(!fullscreen&&root.classList.contains('tool-active')&&(key==='F11'||key==='f'||key==='n')){e.preventDefault();return}
    if(key==='F11'||key==='f'||(fullscreen&&key==='Escape'))return once(switchFullscreen)
    if(key==='Escape')return once(()=>{
      if(editing){editor.escape();return}
      closeOptions()
      message.textContent=''
      setTools(true)
      draw()
    })
    if(key==='n')return once(()=>click('theme'))
    if(key==='t'&&!fullscreen&&!editing)return once(()=>toggle.click())
    if(key==='Ctrl+o'||key==='Ctrl+p'||key==='Ctrl+s'||key==='Ctrl+,')e.preventDefault()
    if(!editing){
      if(key==='Ctrl+o')return once(()=>click('local-file'))
      if(key==='o')return once(()=>click('open'))
      if(key==='h')return once(()=>click('history'))
      if(key==='Ctrl+,')return once(()=>settings.click())
    }
    if(!view)return
    if(cachedView && ['Ctrl+s','Ctrl+p','i','e'].includes(key))return
    if(key==='Ctrl+s')return once(()=>{
      if(get('.saving-panel').hidden)click(root.classList.contains('tool-active')?'exportSelection':editing?'saveEdit':'saving')
    })
    if(!editing){
      if(key==='Ctrl+p')return once(()=>click('printing'))
      if(key==='i')return once(()=>infoButton.click())
      if(key==='e')return once(()=>{if(!fullscreen)setTools(true);click('editing')})
    }else if(!get('.adjustments-panel').hidden){
      if(editor.seamKey(key)){e.preventDefault();stop();return}
      if(key==='Enter'&&!get('.cut').hidden)return once(()=>click('cut'))
      if(key==='g'&&!get('.levelTools').hidden)return once(()=>click('grid'))
      if(!root.classList.contains('tool-active') && (key==='c'||key==='r'||key==='m'))return once(()=>click(key==='c'?'crop':key==='r'?'level':'measure'))
    }
    switch(key){
      case 'ArrowLeft': case ' ': e.preventDefault(); step(1); return
      case 'ArrowRight': e.preventDefault(); step(-1); return
      case 'ArrowUp': case 'ArrowDown': view.move(0,view.height*(key==='ArrowUp' ? .1 : -.1)); break
      case 'Shift+ArrowLeft': case 'Shift+ArrowRight': view.move(view.width*(key==='Shift+ArrowLeft' ? .1 : -.1)); break
      case 'End': if(!view.isScroll)return; view.offset=view.range; break
      case '+': case '=': zoom(1.25); break
      case '-': zoom(.8); break
      case '0': fit(); break
      case 'Home': reset(); break
      default:return
    }
    stop()
    e.preventDefault()
    if(e.repeat)drawMotion()
    else draw()
  }, {signal})
  const touches = new Map<number, { x: number, y: number }>()
  let pinching = false
  type Tap={x:number,y:number,time:number,view:Viewport}
  let down:Tap|undefined, previousTap:Tap|undefined
  function cancelTap(){down=previousTap=undefined}
  const apart=(a:Tap,e:PointerEvent)=>Math.hypot(e.offsetX-a.x,e.offsetY-a.y)

  canvas.onpointerdown = e => {
    if (!view || e.button !== 0) return
    stop()
    canvas.setPointerCapture(e.pointerId)
    if((e.pointerType==='touch'||e.pointerType==='pen') && e.isPrimary && !root.classList.contains('edit-mode')){
      down={x:e.offsetX,y:e.offsetY,time:e.timeStamp,view}
    }else cancelTap()
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
      if (touches.size > 1) {
        pinching = true
        drag = undefined
        editor.interruptSelection()
        return
      }
    }
    if (drag) return
    if (editor.pointer(e)) return
    drag = { id: e.pointerId, x: e.offsetX, y: e.offsetY, time: e.timeStamp }
    vx = vy = 0
  }
  canvas.onpointermove = e => {
    cursor = { x: e.offsetX, y: e.offsetY }
    if(down && apart(down,e)>10)cancelTap()
    const before = touches.get(e.pointerId)
    if (before) touches.set(e.pointerId, cursor)
    if (pinching) {
      if (before && touches.size === 2) {
        const [a, b] = touches.values()
        view?.pinch(before, a === cursor ? b : a, cursor)
        drawMotion()
      }
      return
    }
    if (editor.pointer(e) || !drag) return
    if (drag.id !== e.pointerId) return
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y
    const dt = Math.max(8, e.timeStamp - drag.time)
    vx = dx / dt
    vy = dy / dt
    view?.move(dx, dy)
    drag = { id: drag.id, ...cursor, time: e.timeStamp }
    drawMotion()
  }
  // Consume both releases so a pinch cannot commit a crop or start inertia.
  function endPinch(e: PointerEvent) {
    if (!touches.delete(e.pointerId) || !pinching) return false
    if (!touches.size) pinching = false
    return true
  }
  canvas.onpointercancel = e => {
    cancelTap()
    if (!endPinch(e)) editor.pointer(e)
    drag = undefined
  }
  canvas.onpointerup = e => {
    if (endPinch(e)) return
    if (editor.pointer(e)) {
      if(drag?.id===e.pointerId)drag=undefined
      return
    }
    if (drag?.id !== e.pointerId) return
    if(down && down.view===view && e.timeStamp-down.time<300 && apart(down,e)<=10){
      const first=previousTap
      previousTap={...down,time:e.timeStamp}
      down=undefined
      drag=undefined
      if(first && first.view===view && e.timeStamp-first.time<=350 && apart(first,e)<=32){
        cancelTap()
        tapZoom(e.offsetX,e.offsetY)
      }
      return
    }
    cancelTap()
    if (e.pointerType === 'mouse' && view && !view.isScroll) {
      // A quick drag can end before the final pointermove reaches the WebView.
      view.move(e.offsetX - drag.x, e.offsetY - drag.y)
      drag = undefined
      draw()
      return
    }
    let last = drag.time
    drag = undefined
    if (e.timeStamp - last > 80 || Math.hypot(vx, vy) < .02) return
    function frame(now: number) {
      const dt = Math.max(0, now - last)
      last = now
      const x = inertia(vx, dt), y = inertia(vy, dt)
      if (!view || document.hidden) return
      const {offset,top}=view
      view.move(x.distance,y.distance)
      // An axis that has reached its end cannot contribute more motion.
      vx = offset===view.offset && dt>0 ? 0 : x.speed
      vy = top===view.top && dt>0 ? 0 : y.speed
      if (offset!==view.offset || top!==view.top) drawMotion()
      if (Math.hypot(vx, vy) > .02) animation = requestAnimationFrame(frame)
    }
    animation = requestAnimationFrame(frame)
  }
  return () => {
    current?.image.dispose?.()
    opening?.abort()
    navigatorUI.dispose()
    painter.dispose()
    events.abort()
    void unlisten?.then(dispose => dispose())
    clearTimeout(motionTimer)
    cancelAnimationFrame(motionFrame)
    observer.disconnect()
    stop()
    root.ondrop = root.ondragover = null
    root.replaceChildren()
    root.classList.remove('himotoku', 'reading', 'night')
  }
}
