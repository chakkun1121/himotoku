import { imageWindow, linuxNeedsMaximize } from './window-size'
import { getCurrentWindow, currentMonitor, PhysicalSize, PhysicalPosition } from '@tauri-apps/api/window'

export class DesktopWindow {
  readonly windowControls = getCurrentWindow()
  private resizeRequest = 0
  fitWindow(width: number, height: number) {
    return this.placeWindow({width,height})
  }
  async placeWindow(image?:{width:number,height:number}) {
    const request = ++this.resizeRequest
    const win = this.windowControls
    const [monitor, origin, maximized, fullscreen] = await Promise.all([
      currentMonitor(), win.outerPosition().catch(() => null), win.isMaximized(), win.isFullscreen()
    ])
    if (!monitor || maximized || fullscreen || request !== this.resizeRequest) return
    const area = monitor.workArea
    if (!area.size.width || !area.size.height) return
    const bounds = image && imageWindow(image, area, monitor.scaleFactor, origin ?? area.position)
    if(import.meta.env.HIMOTOKU_LINUX){
      const [outer,inner]=await Promise.all([win.outerSize(),win.innerSize()])
      if(request!==this.resizeRequest)return
      if(linuxNeedsMaximize(area,origin,outer,bounds && {inner,target:bounds})){
        await win.maximize()
        return
      }
    }
    if(!bounds)return
    await win.setSize(new PhysicalSize(bounds.width, bounds.height))
    if (origin && request === this.resizeRequest && (origin.x !== bounds.x || origin.y !== bounds.y))
      await win.setPosition(new PhysicalPosition(bounds.x, bounds.y))
  }
}
