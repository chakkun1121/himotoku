// Copy the sister site's component sources, keeping releases reproducible offline.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
const src=resolve(process.argv[2]??'../emakimono','src')
const out=resolve('packages/ui/print/site')
function copy(name,transform=s=>s){
  const path=resolve(out,name)
  mkdirSync(dirname(path),{recursive:true})
  const source=readFileSync(resolve(src,'pages/split',name),'utf8')
  let result=transform(source)
  if(name.endsWith('/PrintSettings.tsx')){
    const start=result.indexOf('value={scaleOffset}')
    const end=result.indexOf('            </div>',start)
    if(start<0||end<0)throw Error('PrintSettings の倍率欄を確認してください')
    result=(result.slice(0,end)+'              {calibration}\n'+result.slice(end))
      .replace('  scaleOffset: number;', '  calibration: React.ReactNode;\n  scaleOffset: number;')
      .replace('  scaleOffset,','  calibration,\n  scaleOffset,')
      .replace('{printMode === "real" && (','{printMode === "fit" && calibration}\n        {printMode === "real" && (')
  }
  if(name.endsWith('.tsx')){
    // WebKitGTK paints native controls horizontally even in vertical writing.
    result=result.replace(/<input\s+type="(range|number)"[\s\S]*?\/>/g,
      (input,type)=>`<span className="vertical-control ${type==='range'?'slider':'length'}">${input}</span>`)
      .replace(/<select\s[\s\S]*?<\/select>/g,select=>`<Choice>${select}</Choice>`)
    if(result.includes('<Choice>'))result="import { Choice } from '../../choice'\n"+result
  }
  writeFileSync(path,'// From emakimono/src/pages/split/'+name+' via scripts/sync-print.mjs\n'+result)
}
// The viewer supplies orientation and variable image height in place of the site's fixed template.
copy('_components/WorksheetSettings.tsx',source=>{
  const s=source.replace('@/i18n/split','../messages')
  const start=s.indexOf('      <p className='),end=s.indexOf('      <PaperSizeSelector')
  if(start<0||end<start||!s.includes('memoHeightMm: number'))throw Error('WorksheetSettings の構造を確認してください')
  return (s.slice(0,start)+s.slice(end))
    .replace('memoHeightMm: number','children: React.ReactNode').replace('  memoHeightMm,','  children,')
    .replace('<PaperSizeSelector {...paper} />','<PaperSizeSelector {...paper} />\n      {children}')
})
for(const component of ['PrintSettings','PaperSizeSelector','LengthInput']){
  copy('_components/'+component+'.tsx',s=>s.replace('@/i18n/split','../messages').replace('step={unit === "in" ? "0.01" : undefined}','step="any"'))
}
copy('_utils/units.ts')
copy('types.ts',s=>s.slice(s.indexOf('export type AppMode'),s.indexOf('export type SourceMode')))
copy('constants.ts',s=>s.replace('import type { Locale } from "@/i18n";','type Locale = "ja" | "en";').replace(/^export const FIXED_TILE_HOST.*$/m,''))
const labels=readFileSync(resolve(src,'i18n/split/ja.ts'),'utf8')
writeFileSync(resolve(out,'messages.ts'),'// From emakimono/src/i18n/split/ja.ts via scripts/sync-print.mjs\nconst ja = {\n'+
  labels.slice(labels.indexOf('  tabPrint:'),labels.indexOf('  headingPrint:'))+
  labels.slice(labels.indexOf('  paperSize:'),labels.indexOf('  // プレビュー')).replace(/  wsFixed:[\s\S]*?  wsImage:/,'  wsImage:').replace(/  wsOpacityTip:[\s\S]*?  wsMemo:/,'  wsOpacityTip: "薄く印刷すると鉛筆で書き込めます。",\n  wsMemo:').replace('鉛筆書き込み用の薄さ（透明度）','不透明度').replaceAll('**','').replace('💡 ','').trimEnd()+
  '\n}\nexport const useSplitMessages=()=>ja\n')
