import { version } from "../package.json"
import { isTauri } from "@tauri-apps/api/core"
import { TauriDesktopAdapter } from "./adapters/desktop"
import { getCurrentWindow } from '@tauri-apps/api/window'
import { mount } from '../packages/ui'
import { PwaAdapter } from './adapters/pwa'
import { BrowserFallbackAdapter } from './adapters/browser'
const native = isTauri()
const desktop = native && !/Android|iPhone|iPad/i.test(navigator.userAgent)
const backend = desktop ? new TauriDesktopAdapter() : native ? new BrowserFallbackAdapter() : new PwaAdapter()
mount(document.querySelector('main')!, backend, name => {
  document.title = name + ' — himotoku'
  if (desktop) void getCurrentWindow().setTitle(document.title).catch(console.error)
})

if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js?v=' + version).catch(console.error)
}
