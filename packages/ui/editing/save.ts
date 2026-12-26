import { type Edit } from '../../core/edit'
import { read } from './rotation'
import { region, fullPNG } from '../render'
import { type EditorSession } from './session'

export async function save(state: EditorSession, area: Edit) {
  const id = state.version
  if (!state.before) state.close()
  state.message.textContent = '保存中'
  const quality = state.hasCompressionMode() && state.reversible ? 0 : read(state, 'quality')
  let done: boolean
  if (state.backend.save && (state.image.source || state.image.layers?.[0].image.source)) {
    done = await state.backend.save(state.image, area, state.format, quality)
  } else if (state.hasCompressionMode()) {
    const { format, image, opened, backend } = state
    const { w, h } = area
    const { check, encode } = await encoder(format)
    check(w, h)
    const canvas = await region(image, area, { x: 0, y: 0, w, h }, w, h)
    const bytes = await encode(canvas, quality, format === 'j2k')
    const { archiveImage, exportTags } = await import('../../archive')
    const stream =
      format === 'j2k'
        ? (async function* () {
            yield bytes
          })()
        : archiveImage(bytes, format === 'jxl' ? 'jxl' : 'jp2', await exportTags(opened, w, h))
    done = await backend.download(format, stream)
  } else if (state.format === 'bmp') {
    const { fullBMP } = await import('../bmp')
    done = await state.backend.download('bmp', fullBMP(state.image, area, state.progress))
  } else if (state.format === 'png') {
    const { exportTags } = await import('../../archive')
    done = await state.backend.download(
      'png',
      fullPNG(state.image, area, state.progress, await exportTags(state.opened, area.w, area.h))
    )
  } else {
    const canvas = await region(state.image, area, { x: 0, y: 0, w: area.w, h: area.h }, area.w, area.h)
    const mime = state.format === 'jpg' ? 'image/jpeg' : 'image/webp'
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality / 100))
    if (!blob || blob.type !== mime) throw new Error('この形式では保存できません')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const { exportTags, tagged } = await import('../../archive')
    done = await state.backend.download(
      state.format,
      tagged(bytes, state.format, area.w, area.h, await exportTags(state.opened, area.w, area.h))
    )
  }
  if (id === state.version) state.message.textContent = done ? '保存しました' : ''
  return done && id === state.version
}

async function encoder(format: EditorSession['format']) {
  if (format === 'jxl') {
    const { checkJXL, encodeJXL } = await import('../../jxl')
    return { check: checkJXL, encode: encodeJXL }
  }
  const { checkJP2, encodeJP2 } = await import('../../jp2')
  return { check: checkJP2, encode: encodeJP2 }
}
