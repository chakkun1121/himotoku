import { version } from "../package.json"
import { isTauri } from "@tauri-apps/api/core"
import { TauriDesktopAdapter } from "./adapters/desktop"
import { getCurrentWindow } from '@tauri-apps/api/window'
import { mount } from '../packages/ui'
import { FileAdapter } from './adapters/pwa'
import { platform } from '../packages/file-launch'
const native = isTauri()
const target = platform(native)
const backend = target === 'desktop' ? new TauriDesktopAdapter() : new FileAdapter(target)
mount(document.querySelector('main')!, backend, name => {
  document.title = name + ' — himotoku'
  if (target === 'desktop') void getCurrentWindow().setTitle(document.title).catch(console.error)
})

if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js?v=' + version, { updateViaCache: 'none' }).catch(console.error)
}
