import { detectRuler } from './ruler'
import { openIIIF } from './iiif'
import { fullPNG, printPDF, region } from './render'
import { join, level, original, selection, selectedArea, type Edit, type Point, type Format } from '../core/edit'
import type { BackendAdapter, OpenedImage, Viewport } from '../core'
import type { Raster } from '../core/raster'
import type { TilePainter } from './tiles'

const button = (key: string, label: string) => `<button class="${key}"><span>${label}</span></button>`
const number = (key: string, label: string) => `<label>${label}<input class="${key}" inputmode="decimal" value="0"></label>`

export const editTools = button('combine','連結')+button('editing','編集モード')+button('adjustments','編集道具')+button('confirmEdit','適用')+button('saveEdit','保存')+button('cancelEdit','キャンセル')+button('saving','保存')+button('printing','印刷')
export const editDrawers = `
<aside class="drawer open-panel" aria-label="開く" hidden>
  ${button('local-file','ローカルファイル')}
  <button class="remote"><img src="${import.meta.env.BASE_URL}iiif-logo.png" alt="" width="22" height="19"><span>IIIF</span></button>
  ${button('history','履歴から開く')}
  ${button('close-open','閉じる')}
</aside>
<aside class="drawer history-panel" aria-label="履歴から開く" hidden>
  ${button('back-open','戻る')}
  <span class="empty-history">履歴はありません</span>
  <button class="newer-history" hidden><span>新しい履歴</span></button>
  <div class="recent-list"></div>
  <button class="older-history" hidden><span>古い履歴</span></button>
  ${button('clear-history','履歴を全て削除')}
</aside>
<aside class="drawer remote-panel" hidden>
  ${button('back-remote','戻る')}<label>画像情報・目録<input type="url" class="address" placeholder="https://…" spellcheck="false"></label>
  ${button('connect','開く')}${button('full','原寸保存')}
</aside>
<aside class="drawer printing-panel" hidden>
  ${button('paper','A4')}${button('direction','横長')}
  ${number('rows','段数')}${number('over','のりしろ㎜')}${number('printheight','絵の高さ㎜・零で自動')}
  ${button('pdf','PDF保存')}
</aside>
<aside class="drawer combine-panel" hidden>
  ${button('plain','並べる')}${button('align','重なり補正')}${button('separate','解除')}
</aside>
<dialog class="alignDialog" aria-label="重なり補正">
  <strong>重なり補正</strong>
  <section class="alignInfo">処理に時間がかかります。上下の目盛りは自動で照合から外し、画像には残します。</section>
  <section class="alignStatus" role="status"></section>
  ${button('alignStart','開始')}${button('alignCancel','キャンセル')}
</dialog>
<aside class="drawer adjustments-panel" hidden>
  ${button('crop','切り取り')}${button('level','傾き補正')}${button('measure','長さ測定')}
  <section class="levelTools" hidden>
  <small>水平にする二点を選択</small>
  ${number('degrees','角度')}
  <input type="range" class="angle" min="-5" max="5" step="0.01" value="0" aria-label="微調整">
  ${button('grid','方眼')}
  </section>
  <section class="cropTools" hidden>
  ${button('trim','自動余白除去')}<label>縦横比<select class="ratio" aria-label="選択範囲の縦横比">
    <option value="">自由</option>
    ${['1:1','4:5','9:16','16:9','4:3','3:4','3:2','2:3'].map(r=>`<option>${r}</option>`).join('')}
  </select></label>
  ${button('cut','切り抜く')}
  </section>
  <section class="measureTools" hidden>
    <small class="scaleStatus"></small>
    ${number('calibration','１㎝の画素数')}
    ${button('useScale','この二点を１㎝に設定')}
    <strong class="lengthResult" role="status"></strong>
  </section>
  <button class="undo" hidden><span>元に戻す</span></button>
  <button class="seamToggle" hidden><span>継ぎ目</span></button>
  <section class="seams" hidden>
    ${number('pair','継ぎ目')}${number('overlap','重なり幅')}${number('offset','上下差')}
    ${button('adjust','補正適用')}
  </section>
</aside>
<aside class="drawer saving-panel" hidden>
  ${button('format','PNG')}<button class="pc-only tiff-save" hidden><span>TIFF 保存</span></button><label>品質<input class="quality" type="range" min="1" max="100" value="92"></label>
  <button class="scene" hidden><span>選択範囲を書き出す</span></button>
  ${button('all','全体保存')}${button('visible','表示範囲')}${button('backEdit','編集に戻る')}
</aside>`

export function createEditor(root: HTMLElement, backend: BackendAdapter, draw: () => void,
  reset: () => void, viewport: () => Viewport | undefined, closeOthers: () => void, open: (load: (signal:AbortSignal) => Promise<OpenedImage>) => Promise<void>) {
  const el = (name: string) => root.querySelector<HTMLElement>('.'+name)!
  const input = (name: string) => el(name) as HTMLInputElement
  const message = root.querySelector<HTMLElement>('[role=alert]')!
  let opened: OpenedImage
  let image: Raster
  let edit: Edit
  let mode = ''
  const ratio=el('ratio') as HTMLSelectElement
  let selected:Edit|undefined
  let corners:[Point,Point]|undefined
  function updateArea() {
    selected=undefined
    if(corners){
      try {selected=selectedArea(edit,corners[0],corners[1],ratio.value)}
      catch { /* An empty drag has no exportable area. */ }
    }
    for(const name of ['cut','scene'])(el(name) as HTMLButtonElement).disabled=!selected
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
  const panels = ['combine','adjustments','saving','printing','remote','history']
  const close = () => {
    el('open-panel').hidden=true
    panels.forEach(name => { el(name+'-panel').hidden = true })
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
  function cancel() {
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
  el('confirmEdit').hidden = !!backend.saveOnApply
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
      if (image.seams?.length) {
        input('pair').value = '1'
        updatePair()
      }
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
  bind('cancelEdit', discard)
  bind('confirmEdit', () => finish(false))
  function showEditorSave(show:boolean) {
    if (!before || committing) return
    el('adjustments-panel').hidden=show
    el('saving-panel').hidden=!show
    message.textContent=''
  }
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
  })

  bind('close-open',close)
  for(const key of ['back-open','back-remote']) bind(key,()=>{
    close()
    el('open-panel').hidden=false
  })
  function sync() {
    el('undo').hidden=!edit.angle && !edit.x && !edit.y && edit.w===image.naturalWidth && edit.h===image.naturalHeight
    input('degrees').value = String(+edit.angle.toFixed(2))
    input('angle').value = String(edit.angle)
  }
  function setImage(value: Raster) {
    version++
    before = undefined
    calibration.value=''
    image = value
    edit = original(image)
    cancel()
    setEditing(false)
    sync()
    el('combine').hidden = backend.join ? !opened.gallery || opened.gallery.names.length < 2 || !opened.image.source : !!image.remote
    el('trim').hidden = backend.trim ? !image.source : !!image.remote
    el('full').hidden = !image.remote
    el('saving').hidden = false
    if (!image.source && !image.layers?.[0].image.source && format==='tiff') {
      format='png'
      el('format').querySelector('span')!.textContent='PNG'
    }
    el('separate').hidden = !image.layers
    el('seamToggle').hidden = !image.seams?.length
    input('pair').value = '1'
    if (image.seams?.length) updatePair()
    close()
  }
  const dialog = el('alignDialog') as HTMLDialogElement
  const status = el('alignStatus')
  const stop = el('alignCancel') as HTMLButtonElement
  let running: AbortController | undefined
  function load(value: OpenedImage) {
    running?.abort()
    running = undefined
    dialog.close()
    opened = value
    setImage(value.image)
  }
  const plain=el('plain') as HTMLButtonElement
  bind('plain', async () => {
    const id = version
    plain.disabled=true
    message.textContent = '画像の大きさを確認中　'+opened.gallery!.names.length+'枚'
    try {
      const joined = await backend.join!(opened)
      if (id !== version || !joined) return
      setImage(joined)
      reset()
    } finally {
      plain.disabled=false
    }
  })
  bind('align', () => {
    close()
    el('alignInfo').hidden = el('alignStart').hidden = stop.disabled = false
    status.textContent = '対象　'+opened.gallery!.names.length+'枚'
    dialog.showModal()
  })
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
    const total = opened.gallery!.names.length
    const progress = (done: number) => {
      if (controller === running && !controller.signal.aborted)
        status.textContent = '照合中　'+done+'／'+total+'枚'
    }
    el('alignStart').hidden = el('alignInfo').hidden = true
    stop.focus()
    progress(0)
    try {
      const joined = await backend.join!(opened,{signal:controller.signal,progress})
      if (!joined || controller.signal.aborted) return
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
  bind('separate', () => { setImage(opened.image); reset() })
  function read(name: string) {
    const result = Number(input(name).value)
    if (!Number.isFinite(result)) throw new Error('数値を入力してください')
    return result
  }
  const pair = () => Math.trunc(read('pair')) - 1
  function updatePair() {
    const index = pair()
    if (!image.seams?.[index]) throw new Error('継ぎ目の番号を確認してください')
    const [width,dy] = image.seams[index]
    input('overlap').value = String(width)
    input('offset').value = String(dy)
  }
  function centerPair() {
    const view = viewport()
    if (!view || !image.layers) return
    const boundary = image.layers[pair()].x
    view.offset = view.range + view.width / 2 - (boundary-edit.x) * view.w / edit.w
    view.move(0)
    draw()
  }
  input('pair').onchange = () => {
    try { updatePair(); centerPair() } catch(e) { message.textContent = String(e) }
  }
  bind('adjust', () => {
    const i = pair()
    const layers = image.layers!
    const w = Math.round(read('overlap')), dy = Math.round(read('offset'))
    if (!image.seams?.[i] || w < 0 || w >= Math.min(layers[i].w,layers[i+1].w) || Math.abs(dy) >= layers[i].h)
      throw new Error('継ぎ目の指定を確認してください')
    const seams = image.seams.slice()
    seams[i] = [w,dy]
    cancel()
    const old = edit
    image = join(layers.map(l=>l.image), seams)
    edit = {...original(image), angle:old.angle}
    sync()
    reset()
    centerPair()
  })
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
  bind('trim', async () => {
    const id = version
    const rect = await backend.trim!(image)
    if (id === version) crop({...rect, angle:edit.angle})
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

  bind('cut', () => { if(selected) crop(selected) })
  bind('scene',async()=>{
    if(!selected) return
    if(await save(selected)) { showEditorSave(false); message.textContent='保存しました' }
  })
  ratio.onchange=()=>{
    if(mode!=='crop')startSelection('crop')
    else {updateArea();draw()}
  }
  el('full').hidden=true
  input('rows').value='1'
  input('over').value='5'
  let paper: [number,number]=[297,210]
  let landscape=true
  const progress = (s:string) => { message.textContent=s }
  bind('connect', () => open(signal=>openIIIF(input('address').value.trim(),signal)))
  bind('full', async () => {
    close()
    const done=await backend.download('png',fullPNG(image,original(image),progress))
    progress(done?'保存しました':'')
  })
  bind('paper',()=>{
    paper=paper[0]===297?[420,297]:[297,210]
    el('paper').querySelector('span')!.textContent=paper[0]===297?'A4':'A3'
  })
  bind('direction',()=>{
    landscape=!landscape
    el('direction').querySelector('span')!.textContent=landscape?'横長':'縦長'
  })
  bind('pdf',async()=>{
    const rows=read('rows'),overlap=read('over'),height=read('printheight')
    if(!Number.isInteger(rows)||rows<1||overlap<0||height<0) throw new Error('印刷寸法を確認してください')
    close()
    const pdf=printPDF(image,edit,landscape?paper:[paper[1],paper[0]],rows,overlap,height,progress)
    const done=await backend.download('pdf',pdf)
    progress(done?'保存しました':'')
  })
  const formats: Format[] = ['png','webp','jpg','tiff']
  bind('format', () => {
    const native=image.source||image.layers?.[0].image.source
    format = formats[(formats.indexOf(format)+1)%(native?4:3)]
    el('format').querySelector('span')!.textContent = format.toUpperCase()
  })
  async function save(area: Edit) {
    const id = version
    if (!before) close()
    message.textContent = '保存中'
    const quality=read('quality')
    let done: boolean
    if(backend.save && (image.source || image.layers?.[0].image.source)) {
      done=await backend.save(image,area,format,quality)
    } else if(format==='png') done=await backend.download('png',fullPNG(image,area,progress))
    else {
      const canvas=await region(image,area,{x:0,y:0,w:area.w,h:area.h},area.w,area.h)
      const mime=format==='jpg'?'image/jpeg':'image/webp'
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,quality/100))
      if (!blob || blob.type!==mime) throw new Error('この形式では保存できません')
      const bytes=new Uint8Array(await blob.arrayBuffer())
      done=await backend.download(format,(async function*(){yield bytes})())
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
    const active=mode===name
    cancel()
    if(!active) {
      mode=name
      root.classList.toggle('selecting',name!=='seamToggle')
      if(name==='crop')message.textContent='範囲をドラッグ'
    }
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
    if (!mode || mode==='seamToggle' || !el('saving-panel').hidden) return false
    const p={x:e.offsetX,y:e.offsetY}
    if (e.type==='pointercancel') { cancel(); draw(); return true }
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
      if(e.type==='pointerdown'){
        first=point(p)
        corners=undefined
        message.textContent=''
      }else if(first && (e.type==='pointermove'||e.type==='pointerup')){
        corners=[first,point(p)]
        if(e.type==='pointerup')first=undefined
      }
      updateArea()
      if(e.type==='pointerup'&&!selected)message.textContent='選択範囲を広げてください'
    }else if(e.type==='pointerup'){
      if(first){
        try { rotate(edit.angle+level(first,p)) } catch(e) { message.textContent = String(e) }
      }else first=p
    }else if(first && e.type==='pointermove')last=p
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
        const margin=painter.prefetch ? Math.min(right-left,1024/scale) : 0
        for (const l of image.layers) {
          if (l.x>=right+margin || l.x+l.w<=left-margin || l.y>=bottom || l.y+l.h<=top) continue
          ctx.save()
          ctx.translate(l.x,l.y)
          ctx.scale(l.w/l.image.naturalWidth,l.h/l.image.naturalHeight)
          painter.paint(ctx,l.image,true)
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
    if(selected){
      const x=v.x+(selected.x-edit.x)*v.w/edit.w,y=v.y+(selected.y-edit.y)*v.h/edit.h
      const w=selected.w*v.w/edit.w,h=selected.h*v.h/edit.h
      ctx.beginPath()
      ctx.rect(0,0,v.width,v.height)
      ctx.rect(x,y,w,h)
      ctx.fillStyle='#0005'
      ctx.fill('evenodd')
      ctx.strokeStyle='white'
      ctx.lineWidth=3
      ctx.strokeRect(x,y,w,h)
      ctx.strokeStyle='#ac352a'
      ctx.lineWidth=1.5
      ctx.strokeRect(x,y,w,h)
    }
    if (first && mode==='measure') {
      const pos=(p:Point)=>({x:v.x+p.x*v.w/edit.w,y:v.y+p.y*v.h/edit.h})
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
      ctx.strokeRect(first.x-3,first.y-3,6,6)
      if (last && mode==='level') {
        ctx.beginPath(); ctx.moveTo(first.x,first.y);ctx.lineTo(last.x,last.y);ctx.stroke()
      } else if (last) ctx.strokeRect(first.x,first.y,last.x-first.x,last.y-first.y)
    }
    ctx.restore()
  }
  function interruptSelection() {
    if(mode==='measure')return
    first = last = undefined
    draw()
  }
  return { close() {
    close()
    if (mode) { cancel(); draw() }
  }, exitEditing: discard, load, pointer, paint, interruptSelection, get image(){return image}, get edit(){return edit} }
}
