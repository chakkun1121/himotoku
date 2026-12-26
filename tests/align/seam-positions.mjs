import assert from 'node:assert/strict'

export async function testSeamPositions(page) {
  const stationary=await page.evaluate(async()=>{
    const {seamTool,seamTools}=await import('/packages/ui/seam-tool.ts')
    const {join,original}=await import('/packages/core/edit.ts')
    const {Viewport}=await import('/packages/core/index.ts')
    const root=document.createElement('div')
    root.innerHTML=seamTools
    const pages=Array.from({length:3},()=>({naturalWidth:300,naturalHeight:200}))
    for(const zoom of [.25,1,2.5]){
      let image=join(pages),edit=original(image)
      const v=new Viewport(900,400,4.5,0)
      v.zoom=zoom
      const tool=seamTool(root,()=>({image,edit,v}),(i,e)=>{image=i;edit=e},()=>{})
      tool.start()
      if(tool.key('ArrowLeft'))return false
      const input=root.querySelector('.pair')
      input.value='1'
      input.dispatchEvent(new Event('change'))
      const positions=()=>image.layers.map(l=>[v.x+l.x*v.w/edit.w,v.y+l.y*v.h/edit.h])
      const old=positions()
      tool.key('Shift+ArrowRight')
      tool.key('ArrowUp')
      const moved=positions()
      for(let i=0;i<3;i++){
        const dx=moved[i][0]-old[i][0],dy=moved[i][1]-old[i][1]
        if(Math.abs(dx-(i?20*zoom:0))>.001 || Math.abs(dy+(i?2*zoom:0))>.001)return false
      }
    }
    return true
  })
  assert.ok(stationary,'fixed right side at low, normal and high zoom')
}
