// Render the existing app mark and title into NSIS Modern UI's two bitmap slots.
// Run from the repository root with node scripts/installer-art.mjs.
import sharp from 'sharp'
import {resolve} from 'node:path'
import {writeFile} from 'node:fs/promises'

const fontfile=resolve('assets/fonts/衡山毛筆フォント.ttf')
async function label(text,size,x,y){
  const font='KouzanBrushFont '+size
  const {data,info}=await sharp({text:{text:'<span foreground="#372a25">'+text+'</span>',fontfile,font,rgba:true}})
    .png().toBuffer({resolveWithObject:true})
  return {input:data,left:Math.round(x-info.width/2),top:Math.round(y-info.height/2)}
}
async function icon(size,left,top){
  const input=await sharp('assets/himotoku.svg').resize(size,size).png().toBuffer()
  return {input,left,top}
}
async function bitmap(name,w,h,background,layers){
  const rgb=await sharp({create:{width:w,height:h,channels:3,background}})
    .composite(layers).removeAlpha().raw().toBuffer()
  const stride=(w*3+3)&~3
  const file=Buffer.alloc(54+stride*h)
  file.write('BM')
  for(const [at,value] of [[2,file.length],[10,54],[14,40],[18,w],[22,h],[34,stride*h]])
    file.writeUInt32LE(value,at)
  file.writeUInt16LE(1,26)
  file.writeUInt16LE(24,28)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*3, j=54+(h-y-1)*stride+x*3
    file[j]=rgb[i+2];file[j+1]=rgb[i+1];file[j+2]=rgb[i]
  }
  await writeFile('src-tauri/windows/'+name+'.bmp',file)
}
const rail=Buffer.from(`<svg width="164" height="314" xmlns="http://www.w3.org/2000/svg">
  <defs><pattern id="waves" width="32" height="16" patternUnits="userSpaceOnUse">
    <path d="M0 16Q16 -14 32 16 M4 16Q16 -6 28 16 M8 16Q16 2 24 16"
      fill="none" stroke="#b39356" stroke-opacity=".28"/></pattern></defs>
  <rect width="164" height="314" fill="#faf5e9"/>
  <rect y="256" width="164" height="58" fill="url(#waves)"/>
  <rect x="163" width="1" height="314" fill="#e4d9c4"/>
  <rect width="4" height="314" fill="#8e3935"/>
</svg>`)
await bitmap('sidebar',164,314,'white',[{input:rail},await icon(96,36,22),
  ...await Promise.all([...'ひもとく'].map((c,i)=>label(c,28,84,139+30*i)))])
await bitmap('header',150,57,'white',[await label('ひもとく',21,54,29),await icon(42,98,7)])
await bitmap('updates',84,174,'#faf5e9',
  await Promise.all([...'更新の設定'].map((c,i)=>label(c,23,42,29+29*i))))
