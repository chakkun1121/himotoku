import { displayTiles, visibleTiles, type Raster, type Region } from '../core/raster'
import { viewport } from './canvas'

export type Candidate={image:Raster,id:number,region:Region,distance:number}

export class TilePlan {
  private ids = new WeakMap<Raster, number>()
  private serial = 0
  private motion = new WeakMap<Raster,{left:number,scale:number,direction:number}>()

  regions(image:Raster, matrix:DOMMatrix, {width,height}:HTMLCanvasElement, screensAhead:number,
          ahead:Map<string,Candidate>) {
    if (!this.ids.has(image)) this.ids.set(image, ++this.serial)
    const id=this.ids.get(image)!
    const {left,right,top,bottom}=viewport(matrix,width,height)
    const scale = Math.hypot(matrix.a, matrix.b)
    const regions=displayTiles(image,scale,left,top,right,bottom)
    if (screensAhead && !image.remote) {
      const previous=this.motion.get(image)
      const direction=previous?.scale===scale ? Math.sign(left-previous.left)||previous.direction : 0
      this.motion.set(image,{left,scale,direction})
      const margin=(right-left)*screensAhead
      // Keep the viewport's sampling step, including the native 4K safety cap.
      const step=regions[0]?.step ?? displayTiles(image,scale,0,0,right-left,bottom-top)[0]?.step
      if(step){
        const nearby=visibleTiles(image,1/step,left-margin,top,right+margin,bottom,1024)
        for(const r of nearby??[]) {
          const side=r.x>=right ? 1 : r.x+r.w*step<=left ? -1 : 0
          if(!side)continue
          const dx=side>0 ? r.x-right : left-r.x-r.w*step
          const distance=(dx+r.w*step/2)*scale*(direction===side ? 0.5 : 1)
          ahead.set([id,r.step,r.x,r.y].join('/'),{image,id,region:r,distance})
        }
      }
    }
    return {regions,id}
  }
}
