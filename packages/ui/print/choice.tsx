import {useLayoutEffect, useRef, type ReactElement} from 'react'

// Keep the platform picker and its keyboard behaviour. WebKitGTK rotates
// Japanese option text along with the control, so typeset the value separately.
export function Choice({children}:{children:ReactElement}){
  const label=useRef<HTMLSpanElement>(null)
  useLayoutEffect(()=>{
    const node=label.current!
    const select=node.parentElement!.querySelector('select')!
    node.textContent=select.selectedOptions[0]?.textContent??''
  })
  return <span className="choice">{children}<span aria-hidden="true" ref={label}/></span>
}
