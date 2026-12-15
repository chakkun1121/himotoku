import { isTauri } from "@tauri-apps/api/core"
import { TauriDesktopAdapter } from "./adapters/desktop"
import { mount } from '../packages/ui'
import { BrowserFallbackAdapter } from './adapters/browser'
mount(document.querySelector('main')!, isTauri() ? new TauriDesktopAdapter() : new BrowserFallbackAdapter())
