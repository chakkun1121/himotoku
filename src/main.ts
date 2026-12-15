import { isTauri } from "@tauri-apps/api/core"
import { TauriDesktopAdapter } from "./adapters/desktop"
import { getCurrentWindow } from '@tauri-apps/api/window'
import { mount } from '../packages/ui'
import { BrowserFallbackAdapter } from './adapters/browser'
const native = isTauri()
const backend = native ? new TauriDesktopAdapter() : new BrowserFallbackAdapter()
mount(document.querySelector('main')!, backend, name => {
  document.title = name + ' — himotoku'
  if (native) void getCurrentWindow().setTitle(document.title).catch(console.error)
})
