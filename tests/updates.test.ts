import {expect,test} from 'bun:test'
import {newerRelease, needsUpdateCheck} from '../src/updates'

const beta = {channel:'beta', version:'0.6.0-beta.9'}
const stable = {channel:'stable',version:'0.5.0'}
const release = (tag_name:string)=>({tag_name,draft:false,prerelease:tag_name.includes('-beta.')})

test('起動時の更新は同じ配布種別の新しい公開版だけを数値順に案内する',()=>{
  const list = ['v0.6.0-beta.10','v0.6.0-beta.2','v0.6.0','v0.5.1'].map(release)
  expect(newerRelease(beta,list)).toBe('v0.6.0-beta.10')
  expect(newerRelease(stable,list)).toBe('v0.6.0')
  expect(newerRelease({...beta,version:'0.6.0-beta.10'},list)).toBeUndefined()
  expect(newerRelease(stable,[release('v0.5.0'),release('v0.4.10')])).toBeUndefined()
  expect(newerRelease({channel:'dev',version:'0.2.0'},list)).toBeUndefined()
})

test('下書き、配布種別の不一致、不正なタグからリンクを作らない',()=>{
  const list = [
    {...release('v1.0.0'),draft:true},
    {...release('v1.0.0-beta.1'),prerelease:false},
    {...release('v1.0.0'),prerelease:true},
    release('v1.0.0/../../foo'),release('v1.0.0-beta.1?url=example')
  ]
  for(const build of [stable,beta]) expect(newerRelease(build,list)).toBeUndefined()
})

test('deb は APT に任せ、AppImage と他の形式では更新を確認する',async()=>{
  expect(await needsUpdateCheck(async()=>'deb')).toBe(false)
  for (const type of ['appimage','exe','app',null]) {
    expect(await needsUpdateCheck(async()=>type)).toBe(true)
  }
})

test('順次公開中は端末用の配布物がそろった版を案内する',()=>{
  const list=[{...release('v0.6.0-beta.11'),assets:[]},
    {...release('v0.6.0-beta.10'),assets:[{name:'himotoku-beta-v0.6.0-beta.10-android-arm64-debug.apk',state:'uploaded'}]}]
  expect(newerRelease({...beta,platform:'android'},list)).toBe('v0.6.0-beta.10')
  expect(newerRelease({...beta,platform:'windows'},list)).toBeUndefined()
})

import {publishedReleases, updateURL} from '../src/releases'

test('配布ページとアプリでベータの桁数や取得順に依存せず、公開済みの Windows 版を選ぶ',()=>{
  const suffix='windows-x64-setup.exe'
  const entries=['v1.2.0-beta.9','v1.1.0-beta.99','v1.3.0-beta.1','v1.2.0-beta.16'].map(tag=>({
    ...release(tag),assets:[{name:'himotoku-beta-'+tag+'-'+suffix,state:tag==='v1.3.0-beta.1'?'new':'uploaded'}]
  }))
  const list=[...entries,{...release('v2.0.0-beta.1'),draft:true},release('v1.9.0')]
  expect(publishedReleases(list,true).map(r=>r.tag)).toEqual([
    'v1.3.0-beta.1','v1.2.0-beta.16','v1.2.0-beta.9','v1.1.0-beta.99'
  ])
  const build={channel:'beta',version:'1.2.0-beta.9',platform:'desktop',suffix}
  expect(newerRelease(build,list)).toBe('v1.2.0-beta.16')
  expect(newerRelease({...build,version:'1.2.0-beta.16'},list)).toBeUndefined()
})

test('更新ファイルは OS、CPU、配布種別が一致し、公開済みの場合だけ案内する',()=>{
  const normal='v1.2.0', next='v1.2.0-beta.4'
  for(const [build,tag,name] of [
    [{...stable,platform:'android'},normal,'himotoku-arm64-debug.apk'],
    [{...beta,platform:'android'},next,'himotoku-beta-v1.2.0-beta.4-android-arm64-debug.apk'],
    [{...stable,platform:'ios'},normal,'himotoku-ios-unsigned.ipa'],
    [{...beta,platform:'ios'},next,'himotoku-beta-v1.2.0-beta.4-ios-unsigned.ipa'],
    [{...stable,platform:'desktop',suffix:'arm64.AppImage'},normal,'himotoku-arm64.AppImage'],
    [{...beta,platform:'desktop',suffix:'windows-x64-setup.exe'},next,'himotoku-beta-v1.2.0-beta.4-windows-x64-setup.exe'],
    [{...stable,platform:'desktop',suffix:'macos-universal.zip'},normal,'himotoku-macos-universal.zip']
  ] as const){
    const entry=release(tag)
    expect(newerRelease(build,[entry])).toBeUndefined()
    expect(newerRelease(build,[{...entry,assets:[{name,state:'new'}]}])).toBeUndefined()
    expect(newerRelease(build,[{...entry,assets:[{name,state:'uploaded'}]}])).toBe(tag)
    expect(updateURL(build,tag)).toBe('https://github.com/chakkun1121/himotoku/releases/download/'+tag+'/'+name)
  }
})
