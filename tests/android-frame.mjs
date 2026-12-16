import {decode} from 'fast-png'

// The launch page has light paper across the screen. A stale desktop surface
// can leave black gutters even when WebView and screencap sizes already match.
export function fillsPhone(png) {
  const {width,height,channels,data}=decode(png)
  for (const x of [0.1,0.5,0.9]) {
    for (const y of [0.15,0.5,0.85]) {
      const offset=(Math.floor(y*height)*width+Math.floor(x*width))*channels
      if (Math.max(data[offset],data[offset+1],data[offset+2])<20) return false
    }
  }
  return true
}
