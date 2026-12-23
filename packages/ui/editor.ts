import { excludeTool } from './exclude-tool'
import { seamTool } from './seam-tool'
import { mountRatioPicker } from './ratio-picker'
import { drawFrame, handleAt, handleCursor, resizeArea, type Handle } from './crop-frame'
import { detectRuler } from './ruler'
import { openIIIF } from './iiif'
import { ndlExample } from '../core/iiif'
import { fullPNG, region } from './render'
import { excludePages, level, original, selection, selectedArea, type Edit, type Point, type Format } from '../core/edit'
import type { BackendAdapter, OpenedImage, Viewport } from '../core'
import type { Raster } from '../core/raster'
import type { TilePainter } from './tiles'

export function createEditor(root: HTMLElement, backend: BackendAdapter, draw: () => void,
  reset: () => void, viewport: () => Viewport | undefined, closeOthers: () => void, open: (load: (signal:AbortSignal) => Promise<OpenedImage>) => Promise<void>) {
  const el = (name: string) => root.querySelector<HTMLElement>('.'+name)!
  const input = (name: string) => el(name) as HTMLInputElement
  const message = root.querySelector<HTMLElement>('[role=alert]')!
  let opened: OpenedImage
  let image: Raster
  let edit: Edit
  let mode = ''
  let order:number[]=[]
  const exclude=excludeTool(root,draw)
  function picking(){return !el('combine-panel').hidden && !el('excludeTools').hidden}
  function pick(active:boolean){
    el('excludeTools').hidden=!active
    el('combine-panel').classList.toggle('picking',active)
    if(active)exclude.start(opened.gallery!.names,order)
    el('exclude').hidden=order.length<2
    el('align').hidden=order.length<2
    el('separate').hidden=!image?.layers && order.length===opened.gallery?.order.length
    el('separate').querySelector('span')!.textContent=image?.layers?'解除':'全て戻す'
    draw()
  }
  const ratio=mountRatioPicker(root)
  const canvas=root.querySelector('canvas')!
  let resizing:{handle:Handle, start:Edit}|undefined
  function frame(v:Viewport, area:Edit) {
    return {x:v.x+(area.x-edit.x)*v.w/edit.w, y:v.y+(area.y-edit.y)*v.h/edit.h,
      w:area.w*v.w/edit.w, h:area.h*v.h/edit.h}
  }
  function endResize() {
    resizing=undefined
    canvas.style.cursor=''
  }
  let selected:Edit|undefined
  let corners:[Point,Point]|undefined
  function updateArea() {
    selected=undefined
    if(corners){
      try {selected=selectedArea(edit,corners[0],corners[1],ratio.value)}
      catch { /* An empty drag has no exportable area. */ }
    }
    const tool=!!mode
    root.classList.toggle('tool-active',tool)
    ;(el('exportSelection') as HTMLButtonElement).disabled=!selected
    el('cancelEdit').setAttribute('aria-label',tool?'道具の操作をキャンセル':'キャンセル')
    el('cut').hidden=!tool||!el('saving-panel').hidden
    ;(el('cut') as HTMLButtonElement).disabled=(mode==='crop'&&!selected)
    el('confirmEdit').hidden=!!backend.saveOnApply||tool
    ;(el('scene') as HTMLButtonElement).disabled=!selected
    el('scene').hidden=!selected
    for(const name of ['crop','level','measure']) {
      el(name).setAttribute('aria-pressed',String(mode===name))
      el(name+'Tools').hidden=mode!==name
    }
    el('seams').hidden=mode!=='seamToggle'
    el('seamToggle').setAttribute('aria-pressed',String(mode==='seamToggle'))
  }
  updateArea()
  let first: Point | undefined, last: Point | undefined
  let grid = false, format: Format = 'png'
  let version = 0
  const panels = ['combine','adjustments','saving','remote','history']
  const close = () => {
    const highlighted=picking() && exclude.pages.size>0
    el('open-panel').hidden=true
    panels.forEach(name => { el(name+'-panel').hidden = true })
    if(highlighted)draw()
  }
  const calibration=input('calibration')
  let measured:[Point,Point]|undefined
  let scan=0
  function length() {
    if (!measured) return 0
    const [a,b]=measured
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  function report() {
    const px=length(), unit=Number(calibration.value)
    el('lengthResult').textContent=!px?'二点を選択':(unit>0 && Number.isFinite(unit) ?
      '約'+(px/unit).toFixed(2)+'㎝　':'')+px.toFixed(1)+'px'
    ;(el('useScale') as HTMLButtonElement).disabled=!px
  }
  function manual() {
    scan++
    el('scaleStatus').textContent='手動設定'
    report()
  }
  calibration.oninput=manual
  bind('useScale',()=>{
    calibration.value=length().toFixed(3)
    manual()
    measured=undefined
    first=last=undefined
    report()
    draw()
  })
  let priorEdit:Edit|undefined
  function resetDetection(){
    if(priorEdit){edit=priorEdit;sync()}
    priorEdit=undefined
    el('detected').hidden=true
  }
  let checkpoint: {image:Raster,edit:Edit,zoom:number,offset:number,top:number,calibration:string,status:string} | undefined
  function rollbackTool(){
    const old=checkpoint
    cancel()
    if(!old)return
    image=old.image
    edit=old.edit
    calibration.value=old.calibration
    el('scaleStatus').textContent=old.status
    sync()
    const v=viewport()!
    Object.assign(v,{aspect:edit.w/edit.h,zoom:old.zoom,offset:old.offset,top:old.top})
    draw()
  }
  function cancel() {
    checkpoint=undefined
    seam.stop()
    exclude.stop()
    if(message.textContent==='背景を検出中')message.textContent=''
    resetDetection()
    endResize()
    scan++
    measured=undefined
    grid=false
    el('grid').setAttribute('aria-pressed','false')
    mode = ''
    corners=undefined
    updateArea()
    first = last = undefined
    message.textContent = ''
    root.classList.remove('selecting')
  }
  function setEditing(active: boolean) {
    root.classList.toggle('edit-mode', active)
    el('editing').setAttribute('aria-pressed', String(active))
    el('backEdit').hidden=!active
  }
  function bind(name: string, run: () => void | Promise<void>) {
    el(name).onclick = async () => {
      message.textContent = ''
      try { await run() } catch (e) { message.textContent = String(e) }
    }
  }
  let before: { image: Raster, edit: Edit, zoom: number, offset: number, top: number } | undefined
  let committing = false
  setEditing(false)
  bind('editing', () => {
    const v = viewport()
    if (!v || before) return
    closeOthers()
    cancel()
    before = {image, edit: {...edit}, zoom: v.zoom, offset: v.offset, top: v.top}
    setEditing(true)
    el('adjustments-panel').hidden = false
    draw()
  })
  function finish(restore: boolean) {
    const old = before
    if (!old) return
    before = undefined
    version++
    cancel()
    close()
    setEditing(false)
    if (restore) {
      image = old.image
      edit = old.edit
      sync()
      reset()
      const v = viewport()!
      v.zoom = old.zoom
      v.offset = old.offset
      v.top = old.top
      v.move(0)
    }
    draw()
  }
  function discard() { if (!committing) finish(true) }
  bind('cancelEdit', () => {
    if(!mode)return discard()
    if(!el('saving-panel').hidden)showEditorSave(false)
    rollbackTool()
  })
  bind('confirmEdit', () => finish(false))
  function showEditorSave(show:boolean) {
    if (!before || committing || (show && mode && !selected)) return
    el('adjustments-panel').hidden=show
    el('saving-panel').hidden=!show
    updateArea()
    message.textContent=''
  }
  bind('exportSelection',()=>showEditorSave(true))
  bind('saveEdit', () => showEditorSave(!!el('saving-panel').hidden))
  bind('backEdit', () => showEditorSave(false))
  bind('all', async () => {
    if (!before || !backend.saveOnApply) { await save(edit); return }
    if (committing || !before) return
    const session = before
    committing = true
    const controls = ['saveEdit','cancelEdit','adjustments','all','scene','visible','backEdit'].map(name => el(name) as HTMLButtonElement)
    for (const button of controls) button.disabled = true
    try {
      if (await save({...edit}) && before === session) {
        finish(false)
        message.textContent = '保存しました'
      }
    } finally {
      committing = false
      for (const button of controls) button.disabled = false
    }
  })
  for (const name of panels) bind(name, () => {
    if (name==='adjustments' && before && !el('saving-panel').hidden) return showEditorSave(false)
    const panel = el(name+'-panel')
    const show = panel.hidden
    cancel()
    closeOthers()
    close()
    panel.hidden = !show
    if(name==='combine')pick(false)
  })

  bind('close-open',close)
  for(const key of ['back-open','back-remote']) bind(key,()=>{
    close()
    el('open-panel').hidden=false
  })
  function sync() {
    el('seamToggle').hidden=!backend.join || !image.seams?.length || !!image.remote
    el('undo').hidden=!edit.angle && !edit.x && !edit.y && edit.w===image.naturalWidth && edit.h===image.naturalHeight
    input('degrees').value = String(+edit.angle.toFixed(2))
    input('angle').value = String(edit.angle)
  }
  function setImage(value: Raster) {
    version++
    before = undefined
    calibration.value=''
    image = value
    cancel()
    edit = original(image)
    setEditing(false)
    sync()
    el('combine').hidden = backend.join ? !opened.gallery || opened.gallery.names.length < 2 || !opened.image.source : !!image.remote
    el('trim').hidden = backend.trim ? !(image.source || image.layers?.[0].image.source) : !!image.remote
    el('full').hidden = !image.remote
    el('saving').hidden = false
    if (!image.source && !image.layers?.[0].image.source && (format==='tiff'||format==='btf')) {
      format='png'
      syncFormat()
    }
    el('separate').hidden = !image.layers
    close()
  }
  const dialog = el('alignDialog') as HTMLDialogElement
  const status = el('alignStatus')
  const stop = el('alignCancel') as HTMLButtonElement
  let running: AbortController | undefined
  function load(value: OpenedImage) {
    running?.abort()
    running = undefined
    printing.close()
    dialog.close()
    opened = value
    order=value.gallery?.order??[]
    setImage(value.image)
  }
  bind('exclude',()=>pick(true))
  bind('backCombine',()=>pick(false))
  bind('trash',()=>{
    if(!picking()||!exclude.pages.size)return
    const result=image.layers?excludePages(image,exclude.pages,edit):undefined
    order=order.filter((_,i)=>!exclude.pages.has(i))
    if(result){
      image=result.image
      edit=result.edit
      sync()
      reset()
    }
    pick(false)
    message.textContent='連結から外しました　残り'+order.length+'枚'
  })
  const plain=el('plain') as HTMLButtonElement
  bind('plain', async () => {
    const id = version
    plain.disabled=true
    message.textContent = '画像の大きさを確認中　'+opened.gallery!.names.length+'枚'
    try {
      const joined = await backend.join!(opened,undefined,order)
      if (id !== version || !joined) return
      setImage(joined)
      reset()
    } finally {
      plain.disabled=false
    }
  })
  let pair:number|undefined
  function confirmAlignment(target?:number) {
    pair=target
    if(pair===undefined)close()
    el('alignInfo').hidden = el('alignStart').hidden = stop.disabled = false
    status.textContent = pair===undefined ? '対象　'+order.length+'枚' : '右から'+(pair+1)+'枚目と'+(pair+2)+'枚目を照合'
    dialog.showModal()
  }
  bind('align',()=>confirmAlignment())
  bind('autoPair',()=>{if(mode==='seamToggle'&&seam.index>=0)confirmAlignment(seam.index)})
  function cancelAlignment() {
    if (!running) return dialog.close()
    stop.disabled = true
    status.textContent = '中止中'
    running.abort()
  }
  bind('alignCancel', cancelAlignment)
  dialog.oncancel = e => { e.preventDefault(); cancelAlignment() }
  bind('alignStart', async () => {
    if (running) return
    const controller = running = new AbortController()
    const total = pair===undefined?order.length:2
    const target=pair
    const progress = (done: number) => {
      if (controller === running && !controller.signal.aborted)
        status.textContent = '照合中　'+done+'／'+total+'枚'
    }
    el('alignStart').hidden = el('alignInfo').hidden = true
    stop.focus()
    progress(0)
    try {
      const joined = await backend.join!(opened,{signal:controller.signal,progress,pair:target===undefined?undefined:
        [image.layers![target].image.source!.index,image.layers![target+1].image.source!.index]},order)
      if (!joined || controller.signal.aborted) return
      if(target!==undefined){
        const match=joined.seams?.[0]
        if(mode==='seamToggle' && seam.index===target && match){
          const scale=image.layers![target].h/joined.layers![0].h
          seam.apply(match[0]*scale,match[1]*scale)
        }
        return
      }
      setImage(joined)
      reset()
    } catch (error) {
      if (!controller.signal.aborted) throw error
    } finally {
      if (running === controller) {
        running = undefined
        dialog.close()
      }
    }
  })
  bind('separate', () => { order=opened.gallery!.order;setImage(opened.image); reset() })
  function read(name: string) {
    const result = Number(input(name).value)
    if (!Number.isFinite(result)) throw new Error('数値を入力してください')
    return result
  }
  const seam=seamTool(root,()=>({image,edit,v:viewport()!}),(next,area)=>{
    image=next
    edit=area
    sync()
  },draw)
  function rotate(value: number) {
    first=last=undefined
    edit.angle = Math.round(value*100)/100
    sync()
    draw()
  }
  input('degrees').onchange = () => {
    try { rotate(read('degrees')) } catch(e) { message.textContent = String(e) }
  }
  input('angle').oninput = () => rotate(read('angle'))
  bind('grid', () => { grid = !grid; el('grid').setAttribute('aria-pressed',String(grid)); draw() })
  bind('undo', () => { cancel(); edit = original(image); grid = false; sync(); reset() })
  function crop(value: Edit) { cancel(); edit = value; sync(); reset() }
  function adjustDetected(value:number){
    if(!priorEdit || !Number.isFinite(value))return
    edit.angle=Math.max(-45,Math.min(45,Math.round(value*100)/100))
    input('cropDegrees').value=String(edit.angle)
    input('cropAngle').value=String(edit.angle)
    sync()
    updateArea()
    draw()
  }
  input('cropAngle').oninput=()=>adjustDetected(Number(input('cropAngle').value))
  input('cropDegrees').onchange=()=>adjustDetected(Number(input('cropDegrees').value))
  bind('cropReset',()=>{resetDetection();corners=undefined;updateArea();draw()})
  bind('trim', async () => {
    const request=++scan
    const button=el('trim') as HTMLButtonElement
    button.disabled=true
    message.textContent='背景を検出中'
    try{
      const rect=await backend.trim!(image)
      if(request!==scan || mode!=='crop')return
      // Restore free selection: a previous social preset must not cut the detected work.
      const originalFrame=priorEdit??edit
      if(originalFrame.x===0 && originalFrame.w===image.naturalWidth){
        const x=Math.min(0,rect.x)
        edit={...originalFrame,x,w:Math.max(image.naturalWidth,rect.x+rect.w)-x}
      }
      const a={x:Math.max(0,rect.x-edit.x),y:Math.max(0,rect.y-edit.y)}
      const b={x:Math.min(edit.w,rect.x+rect.w-edit.x),y:Math.min(edit.h,rect.y+rect.h-edit.y)}
      if(b.x<=a.x||b.y<=a.y)throw new Error('範囲を検出できませんでした')
      priorEdit={...originalFrame}
      ratio.value=''
      ratio.querySelector('b')!.textContent='自由'
      corners=[a,b]
      el('detected').hidden=false
      message.textContent=''
      adjustDetected(rect.angle)
    }catch(error){if(request===scan)throw error}
    finally{button.disabled=false}
  })
  if(!backend.join) {
    const dialog=document.createElement('dialog')
    dialog.className='alignDialog install-prompt'
    dialog.setAttribute('aria-label','デスクトップ版のご案内')
    dialog.innerHTML=`<strong></strong><p>この機能はパソコンに「ひもとく」をインストールすると使えます。</p>
      <small>Linux・Windows・macOS 対応</small>
      <a href="https://himotoku.chakkun1121.com/download/" target="_blank" rel="noopener noreferrer">ダウンロードページへ</a>
      <button autofocus><span>閉じる</span></button>`
    root.append(dialog)
    dialog.querySelector('button')!.onclick=()=>dialog.close()
    dialog.querySelector('a')!.onclick=e=>{
      const port=(window as Window & {imagePicker?:MessagePort}).imagePicker
      if(port){e.preventDefault();port.postMessage('downloads')}
    }
    el('tiff-save').hidden=false
    for(const item of root.querySelectorAll<HTMLButtonElement>('.pc-only,.combine,.trim')) {
      const label=item.matches('.combine')?'連結・重なり補正':item.textContent!.trim()
      item.classList.add('pc-only')
      item.setAttribute('aria-description','デスクトップ版のインストール案内を開きます')
      item.setAttribute('aria-haspopup','dialog')
      item.onclick=()=>{
        dialog.querySelector('strong')!.textContent=label
        dialog.querySelector('p')!.textContent=label==='ExifTool 連携'
          ?'パソコンに「ひもとく」と ExifTool をインストールすると使えます。'
          :'パソコンに「ひもとく」をインストールすると使えます。'
        dialog.showModal()
      }
    }
  }

  bind('cut', () => {
    if(mode==='crop' && selected) crop(selected)
    else if(mode==='level'||mode==='seamToggle'||mode==='measure') { cancel(); draw() }
  })
  bind('scene',async()=>{
    if(!selected) return
    if(await save(selected)) { showEditorSave(false); message.textContent='保存しました' }
  })
  ratio.onchange=()=>{
    if(mode!=='crop')startSelection('crop')
    else {updateArea();draw()}
  }
  el('full').hidden=true
  const progress = (s:string) => { message.textContent=s }
  bind('ndl-example',()=>open(signal=>openIIIF(ndlExample,signal)))
  bind('connect', () => open(signal=>openIIIF(input('address').value.trim(),signal)))
  bind('full', async () => {
    close()
    const done=await backend.download('png',fullPNG(image,original(image),progress))
    progress(done?'保存しました':'')
  })
  const printing=el('printing-panel') as HTMLDialogElement
  printing.addEventListener('close',()=>{
    if(printing.returnValue==='saved')progress('保存しました')
  })
  bind('printing',async()=>{
    cancel()
    closeOthers()
    close()
    const {showPrint}=await import('./print/dialog')
    showPrint(printing,image,edit,backend)
  })
  let reversible=true
  const hasCompressionMode=()=>format==='jxl'||format==='jp2'||format==='j2k'
  const formats: Format[] = ['png','webp','jpg','tiff','jp2','j2k','jxl','bmp','btf']
  bind('jp2Mode',()=>{reversible=!reversible;syncFormat()})
  function syncQuality(){
    const value=input('quality').value+'%'
    el('quality-value').textContent=value
    input('quality').setAttribute('aria-valuetext',value)
  }
  input('quality').oninput=syncQuality
  function syncFormat(){
    el('jp2Mode').hidden=!hasCompressionMode()
    el('jp2Mode').querySelector('span')!.textContent=reversible?'可逆':'非可逆'
    el('quality-control').hidden=format!=='jpg'&&format!=='webp'&&(!hasCompressionMode()||reversible)
    el('format').querySelector('span')!.textContent = format==='btf'?'BigTIFF':format.toUpperCase()
    syncQuality()
  }
  syncFormat()
  bind('format', () => {
    const native=image.source||image.layers?.[0].image.source
    const choices=native?formats:formats.filter(f=>f!=='tiff'&&f!=='btf')
    format = choices[(choices.indexOf(format)+1)%choices.length]
    syncFormat()
  })
  async function save(area: Edit) {
    const id = version
    if (!before) close()
    message.textContent = '保存中'
    const quality=hasCompressionMode()&&reversible?0:read('quality')
    let done: boolean
    if(backend.save && (image.source || image.layers?.[0].image.source)) {
      done=await backend.save(image,area,format,quality)
    } else if(format==='jxl'){
      const {checkJXL,encodeJXL}=await import('../jxl')
      checkJXL(area.w,area.h)
      const canvas=await region(image,area,{x:0,y:0,w:area.w,h:area.h},area.w,area.h)
      const bytes=await encodeJXL(canvas,quality)
      const {archiveImage,exportTags}=await import('../archive')
      done=await backend.download('jxl',archiveImage(bytes,'jxl',await exportTags(opened,area.w,area.h)))
    } else if(hasCompressionMode()){
      const raw=format==='j2k',ext=format
      const {checkJP2,encodeJP2}=await import('../jp2')
      checkJP2(area.w,area.h)
      const canvas=await region(image,area,{x:0,y:0,w:area.w,h:area.h},area.w,area.h)
      const bytes=await encodeJP2(canvas,quality,raw)
      const {archiveImage,exportTags}=await import('../archive')
      done=await backend.download(ext,raw?(async function*(){yield bytes})():archiveImage(bytes,'jp2',await exportTags(opened,area.w,area.h)))
    } else if(format==='bmp'){
      const {fullBMP}=await import('./bmp')
      done=await backend.download('bmp',fullBMP(image,area,progress))
    } else if(format==='png'){
      const {exportTags}=await import('../archive')
      done=await backend.download('png',fullPNG(image,area,progress,await exportTags(opened,area.w,area.h)))
    } else {
      const canvas=await region(image,area,{x:0,y:0,w:area.w,h:area.h},area.w,area.h)
      const mime=format==='jpg'?'image/jpeg':'image/webp'
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,quality/100))
      if (!blob || blob.type!==mime) throw new Error('この形式では保存できません')
      const bytes=new Uint8Array(await blob.arrayBuffer())
      const {exportTags,tagged}=await import('../archive')
      done=await backend.download(format,tagged(bytes,format,area.w,area.h,await exportTags(opened,area.w,area.h)))
    }
    if (id === version) message.textContent = done ? '保存しました' : ''
    return done && id === version
  }
  function point(p: Point) {
    const v = viewport()!
    return { x:(p.x-v.x)*edit.w/v.w, y:(p.y-v.y)*edit.h/v.h }
  }
  bind('visible', async () => {
    const v = viewport()!
    await save(selection(edit,point({x:0,y:0}),point({x:v.width,y:v.height})))
  })
  function startSelection(name:string) {
    if(mode||!before)return
    cancel()
    const v=viewport()!
    checkpoint={image,edit:{...edit},zoom:v.zoom,offset:v.offset,top:v.top,calibration:calibration.value,status:el('scaleStatus').textContent}
    mode=name
    if(name==='seamToggle')seam.start()
    root.classList.toggle('selecting',name!=='seamToggle')
    if(name==='crop')message.textContent='範囲をドラッグ'
    updateArea()
    draw()
  }
  for(const name of ['crop','level','seamToggle']) bind(name,()=>startSelection(name))
  bind('measure',async()=>{
    startSelection('measure')
    if(mode!=='measure')return
    message.textContent=''
    report()
    if(calibration.value)return
    const request=++scan
    el('scaleStatus').textContent='目盛りを検索中'
    const pitch=await detectRuler(image).catch(()=>undefined)
    if(request!==scan)return
    if(pitch)calibration.value=(pitch*10).toFixed(2)
    el('scaleStatus').textContent=pitch?'推定・一目盛り１㎜と仮定':'目盛り未検出・手動設定'
    report()
  })
  function pointer(e: PointerEvent) {
    if(picking() && image.layers)return exclude.pointer(e,point({x:e.offsetX,y:e.offsetY}),image,edit)
    if (!mode || !el('saving-panel').hidden) return false
    if(mode==='seamToggle')return seam.pointer(e)
    const p={x:e.offsetX,y:e.offsetY}
    if (e.type==='pointercancel') { interruptSelection(); return true }
    if(mode==='measure'){
      if(e.type==='pointerup') {
        const q=point(p)
        if(q.x<0 || q.y<0 || q.x>edit.w || q.y>edit.h)return true
        if(!first || measured) {
          first=q
          last=measured=undefined
        } else {
          last=q
          measured=[first,q]
        }
        report()
      } else if(first && !measured && e.type==='pointermove')last=point(p)
    }else if(mode==='crop'){
      if(!first) {
        const handle=selected && handleAt(frame(viewport()!,selected),p,e.pointerType==='touch'?22:10)
        canvas.style.cursor=handleCursor(handle)
        if(e.type!=='pointerdown') return true
        scan++
        first=point(p)
        if(handle && selected) resizing={handle,start:selected}
        else corners=undefined
        message.textContent=''
      }else if(e.type==='pointermove'||e.type==='pointerup'){
        const q=point(p)
        corners=resizing ? resizeArea(edit,resizing.start,resizing.handle,{x:q.x-first.x,y:q.y-first.y},ratio.value) : [first,q]
        if(e.type==='pointerup') { first=undefined; endResize() }
      }
      updateArea()
      if(e.type==='pointerup'&&!selected)message.textContent='選択範囲を広げてください'
    }else if(e.type==='pointerup'){
      const q=point(p)
      if(first){
        try { rotate(edit.angle+level(first,q)) } catch(e) { message.textContent = String(e) }
      }else first=q
    }else if(first && e.type==='pointermove')last=point(p)
    draw()
    return true
  }
  function paint(ctx:CanvasRenderingContext2D, v:Viewport, painter: TilePainter, overview=false) {
    const remote=image.remote || image.layers?.[0].image.remote
    // Unedited IIIF pages can be drawn directly into the visible canvas.
    // Avoid a full-surface copy for each decoded tile on HiDPI WebKit.
    const direct=remote && !overview && !first && !selected && !grid && !edit.angle && !edit.x && !edit.y &&
      edit.w===image.naturalWidth && edit.h===image.naturalHeight
    if (!direct) ctx.clearRect(0,0,v.width,v.height)
    ctx.save()
    ctx.translate(v.x,v.y)
    const scale=v.w/edit.w
    ctx.scale(scale,scale)
    if (direct) {
      painter.remote.paint(ctx,image,true)
      ctx.restore()
      return
    }
    ctx.beginPath()
    ctx.rect(0,0,edit.w,edit.h)
    ctx.clip()
    const cx=image.naturalWidth/2, cy=image.naturalHeight/2
    ctx.translate(cx-edit.x,cy-edit.y)
    ctx.rotate(edit.angle*Math.PI/180)
    ctx.translate(-cx,-cy)
    if (remote) painter.remote.paint(ctx,image)
    else {
      painter.beginFrame()
      if (!image.layers) painter.paint(ctx,image)
      else {
        // A folder can contain thousands of pages. Invert the viewport once
        // and skip off-screen pages before allocating per-page transforms.
        const inverse=ctx.getTransform().inverse()
        const {width,height}=ctx.canvas
        const corners=[[0,0],[width,0],[0,height],[width,height]].map(([x,y])=>inverse.transformPoint({x,y}))
        const xs=corners.map(p=>p.x), ys=corners.map(p=>p.y)
        const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys)
        const margin=(right-left)*painter.screensAhead
        const highlight=!overview && picking()
        const pairIndex=!overview && mode==='seamToggle'?seam.index:-1
        for (let i=0;i<image.layers.length;i++) {
          const l=image.layers[i]
          if (l.x>=right+margin || l.x+l.w<=left-margin || l.y>=bottom || l.y+l.h<=top) continue
          ctx.save()
          ctx.translate(l.x,l.y)
          ctx.scale(l.w/l.image.naturalWidth,l.h/l.image.naturalHeight)
          if(pairIndex>=0 && i>pairIndex)ctx.globalAlpha=.5
          painter.paint(ctx,l.image,true)
          if(highlight && exclude.pages.has(i)){
            ctx.fillStyle='rgba(165,34,20,.55)'
            ctx.fillRect(0,0,l.image.naturalWidth,l.image.naturalHeight)
          }
          if(pairIndex>=0 && i<=pairIndex){
            ctx.fillStyle='rgba(110,110,110,.42)'
            ctx.fillRect(0,0,l.image.naturalWidth,l.image.naturalHeight)
          }
          ctx.restore()
        }
      }
      painter.endFrame()
    }
    ctx.restore()
    if (overview) return
    ctx.save()
    if (grid) {
      ctx.strokeStyle='#777a'
      ctx.beginPath()
      for (let x=0;x<v.width;x+=48){ctx.moveTo(x,0);ctx.lineTo(x,v.height)}
      for (let y=0;y<v.height;y+=48){ctx.moveTo(0,y);ctx.lineTo(v.width,y)}
      ctx.stroke()
    }
    if(mode==='seamToggle')seam.paint(ctx)
    if(selected) drawFrame(ctx,frame(v,selected),v.width,v.height)
    const pos=(p:Point)=>({x:v.x+p.x*v.w/edit.w,y:v.y+p.y*v.h/edit.h})
    if (first && mode==='measure') {
      const a=pos(first),b=pos(last??first)
      ctx.beginPath()
      ctx.moveTo(a.x,a.y)
      ctx.lineTo(b.x,b.y)
      for(const p of [a,b])ctx.rect(p.x-3,p.y-3,6,6)
      ctx.strokeStyle='white'
      ctx.lineWidth=4
      ctx.stroke()
      ctx.strokeStyle='#ac352a'
      ctx.lineWidth=2
      ctx.stroke()
    }
    if (first && mode==='level') {
      ctx.strokeStyle='#cc3f1b'
      ctx.lineWidth=2
      const a=pos(first)
      ctx.strokeRect(a.x-3,a.y-3,6,6)
      if (last) {
        const b=pos(last)
        ctx.beginPath()
        ctx.moveTo(a.x,a.y)
        ctx.lineTo(b.x,b.y)
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  function interruptSelection() {
    seam.stop()
    exclude.stop()
    if(mode==='measure')return
    endResize()
    if(mode==='level') last=undefined
    else first = last = undefined
    draw()
  }
  function escape() {
    if (!before) return false
    if (committing) return true
    if (!el('saving-panel').hidden) showEditorSave(false)
    else if (first || corners || measured) {
      endResize()
      resetDetection()
      first=last=measured=corners=undefined
      updateArea()
      if(mode==='measure') report()
      message.textContent=''
    } else if (mode) rollbackTool()
    else discard()
    draw()
    return true
  }
  return { close() {
    printing.close()
    close()
    if (mode) rollbackTool()
  }, seamKey:(key:string)=>mode==='seamToggle' && seam.key(key), escape, load, pointer, paint, interruptSelection, get image(){return image}, get edit(){return edit} }
}
