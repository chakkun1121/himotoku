export function fitsGrid(width:number,height:number){
  return [width,height].every(n=>n>=110&&n<=1200)
}

export function* gridLines(width:number,height:number){
  // Place the origin at the centre. Partial cells continue to the edges.
  for(let i=1-Math.ceil(width/20);i<width/20;i++){
    const x=width/2+i*10
    yield [x,0,x,height]
  }
  for(let i=1-Math.ceil(height/20);i<height/20;i++){
    const y=height/2+i*10
    yield [0,y,width,y]
  }
}

// The first visible tick reveals how far the print driver clips the PDF.
export function* edgeTicks(width:number,height:number){
  const cx=width/2,cy=height/2
  for(let d=1;d<=20;d++){
    const half=d%5===0?5:2.5
    for(const x of [d,width-d]){
      yield {line:[x,cy-half,x,cy+half] as const,x,y:cy-7,d}
    }
    for(const y of [d,height-d]){
      yield {line:[cx-half,y,cx+half,y] as const,x:cx+8,y,d}
    }
  }
}

function frames(width:number,height:number){
  // The outer stroke is wholly inside the page. The inner stroke centres are 100 mm apart.
  return [[(width-100)/2,(height-100)/2,100,100,.5],[.5,.5,width-1,height-1,1]]
}

export function gridPreview(width:number,height:number){
  const canvas=document.createElement('canvas')
  const density=1200/Math.max(width,height)
  canvas.width=Math.round(width*density)
  canvas.height=Math.round(height*density)
  const ctx=canvas.getContext('2d')!
  ctx.scale(density,density)
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  ctx.lineWidth=Math.max(.15,1/density)
  ctx.strokeStyle='#999'
  for(const [x1,y1,x2,y2] of gridLines(width,height)){
    ctx.beginPath()
    ctx.moveTo(x1,y1)
    ctx.lineTo(x2,y2)
    ctx.stroke()
  }
  ctx.strokeStyle='#000'
  for(const [x,y,w,h,stroke] of frames(width,height)){
    ctx.lineWidth=Math.max(stroke,1/density)
    ctx.strokeRect(x,y,w,h)
  }
  ctx.lineWidth=Math.max(.16,1/density)
  ctx.fillStyle='#000'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  ctx.font='2.47px sans-serif'
  for(const {line,x,y,d} of edgeTicks(width,height)){
    ctx.beginPath()
    ctx.moveTo(line[0],line[1])
    ctx.lineTo(line[2],line[3])
    ctx.stroke()
    if(d%5===0)ctx.fillText(String(d),x,y)
  }
  return canvas
}

// The reference sheet always uses PDF millimetres, never the current correction.
export async function* gridPDF(width:number,height:number){
  const {jsPDF}=await import('jspdf')
  const pdf=new jsPDF({unit:'mm',format:[width,height],orientation:width>height?'landscape':'portrait'})
  pdf.setDrawColor(153)
  for(const [x1,y1,x2,y2] of gridLines(width,height)){
    pdf.line(x1,y1,x2,y2)
  }
  pdf.setDrawColor(0)
  for(const [x,y,w,h,stroke] of frames(width,height)){
    pdf.setLineWidth(stroke)
    pdf.rect(x,y,w,h)
  }
  pdf.setLineWidth(.16)
  pdf.setFontSize(7)
  for(const {line,x,y,d} of edgeTicks(width,height)){
    pdf.line(...line)
    if(d%5===0)pdf.text(String(d),x,y,{align:'center',baseline:'middle'})
  }
  yield new Uint8Array(pdf.output('arraybuffer'))
}
