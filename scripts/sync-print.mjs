// Copy the sister site's component sources, keeping releases reproducible offline.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
const src=resolve(process.argv[2]??'../emakimono','src')
const out=resolve('packages/ui/print/site')
function copy(name,transform=s=>s){
  const path=resolve(out,name)
  mkdirSync(dirname(path),{recursive:true})
  const source=readFileSync(resolve(src,'pages/split',name),'utf8')
  writeFileSync(path,'// From emakimono/src/pages/split/'+name+' via scripts/sync-print.mjs\n'+transform(source))
}
for(const component of ['PrintSettings','WorksheetSettings','PaperSizeSelector','LengthInput']){
  copy('_components/'+component+'.tsx',s=>s.replace('@/i18n/split','../messages').replace('step={unit === "in" ? "0.01" : undefined}','step="any"'))
}
copy('_utils/units.ts')
copy('types.ts',s=>s.slice(s.indexOf('export type AppMode'),s.indexOf('export type SourceMode')))
copy('constants.ts',s=>s.replace('import type { Locale } from "@/i18n";','type Locale = "ja" | "en";').replace(/^export const FIXED_TILE_HOST.*$/m,''))
const labels=readFileSync(resolve(src,'i18n/split/ja.ts'),'utf8')
writeFileSync(resolve(out,'messages.ts'),'// From emakimono/src/i18n/split/ja.ts via scripts/sync-print.mjs\nconst ja = {\n'+
  labels.slice(labels.indexOf('  tabPrint:'),labels.indexOf('  headingPrint:'))+
  labels.slice(labels.indexOf('  paperSize:'),labels.indexOf('  // プレビュー')).replaceAll('**','').replace('💡 ','').trimEnd()+
  '\n}\nexport const useSplitMessages=()=>ja\n')
