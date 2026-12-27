import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'

const corrections=JSON.parse(readFileSync(new URL('./release-corrections.json',import.meta.url),'utf8'))
export function changes(log){
  const items=new Set()
  for(const entry of log.split('\0')){
    const lines=entry.trim().split('\n')
    const hash=lines[0]
    if(Object.hasOwn(corrections,hash)){
      items.add(corrections[hash])
      continue
    }
    if(/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(hash))lines.shift()
    const [subject,...body]=lines
    if(!subject)continue
    const notes=body.filter(line=>/^変更点[:：]\s*\S/.test(line))
    if(notes.length){
      for(const line of notes)items.add(line.replace(/^変更点[:：]\s*/,''))
    }else items.add(subject.replace(/^[a-z]+(?:\([^)]+\))?!?:\s*/,''))
  }
  return [...items].map(line=>'- '+line).join('\n')
}

export function notes(tag,sha,repo,published){
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
  const beta=tag.includes('-beta.')
  const eligible=published.filter(t=>/^v\d+\.\d+\.\d+(-beta\.\d+)?$/.test(t)
    && t!==tag && (beta || !t.includes('-beta.')))
  const tags=new Set(eligible)
  const history=git('log','--first-parent','--decorate=short','--format=%D',sha)
  const previous=history.split(/, |\n/).filter(t=>t.startsWith('tag: ')).map(t=>t.slice(5)).find(t=>tags.has(t))
  const log=git('log','--no-merges','--format=%H%n%B%x00',previous?previous+'..'+sha:sha)
  const url='https://github.com/'+repo
  const title=previous?previous+' からの変更点':'主な変更点'
  const compare=previous?' · [変更の一覧]('+url+'/compare/'+previous+'...'+tag+')':''
  return '## '+title+'\n\n'+(changes(log)||'同じ内容で再ビルドしました。')+
    '\n\n[ビルド元 '+sha.slice(0,7)+']('+url+'/commit/'+sha+')'+compare+'\n\n## 配布ファイル\n'
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const [tag,sha]=process.argv.slice(2)
  const repo=process.env.GITHUB_REPOSITORY
  const published=execFileSync('gh',['api','repos/'+repo+'/releases?per_page=100','--paginate',
    '--jq','.[] | select(.draft == false) | .tag_name'],{encoding:'utf8'}).trim().split('\n')
  console.log(notes(tag,sha,repo,published))
}
