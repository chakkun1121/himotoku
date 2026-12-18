// Detect a row of evenly spaced dark or light tick marks. Reject isolated
// patterns and require several rows to agree before suggesting a scale.
export function tickPitch(pixels:Uint8ClampedArray,w:number,h:number) {
  const votes:number[]=[]
  for(let y=0;y<h;y++) {
    const row=pixels.subarray(y*w*4,(y+1)*w*4)
    let low=255,high=0
    for(let i=0;i<row.length;i+=4) {
      low=Math.min(low,row[i])
      high=Math.max(high,row[i])
    }
    if(high-low<55)continue
    const mid=(low+high)/2
    let start=0,last=0,count=0,best=0,pitch=0
    for(let x=1;x<w;x++) {
      if(row[(x-1)*4]<mid || row[x*4]>=mid)continue
      const gap=x-last
      if(count && gap>=3 && (count===1 || Math.abs(gap-(last-start)/(count-1))<=1.2)) {
        count++
      } else {
        count=1
        start=x
      }
      last=x
      if(count>best && count>=16) {
        best=count
        pitch=(last-start)/(count-1)
      }
    }
    if(pitch)votes.push(pitch)
  }
  if(votes.length<3)return
  votes.sort((a,b)=>a-b)
  const median=votes[Math.floor(votes.length/2)]
  const matches=votes.filter(v=>Math.abs(v-median)<median*.04)
  if(matches.length>=3 && matches.length>=votes.length*.65)
    return matches.reduce((a,b)=>a+b,0)/matches.length
}
