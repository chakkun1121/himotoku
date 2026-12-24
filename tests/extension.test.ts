import {test, expect} from 'bun:test'
import {runInNewContext} from 'node:vm'
import {unzipSync, strFromU8} from 'fflate'
import {buildExtension} from '../scripts/extension.mjs'

const url = 'https://dl.ndl.go.jp/api/iiif/2541003/manifest.json'
const manifest = {'@context':'http://iiif.io/api/presentation/2/context.json','@type':'sc:Manifest','@id':url,sequences:[]}
const image = {'@context':'https://iiif.io/api/image/3/context.json',id:url,width:320,height:100}

function unpack(version:string) {
  const {name, bytes} = buildExtension(version)
  const files = unzipSync(bytes)
  const config = JSON.parse(strFromU8(files['manifest.json']))
  const source = strFromU8(files['iiif.js'])
  function open(json:unknown, href=url, contentType='application/json', frame=false) {
    let destination:string|undefined
    const style = {visibility:'',removeProperty(){this.visibility=''}}
    const window = {top:{},addEventListener(){}}
    if (!frame) window.top = window
    const location = Object.assign(new URL(href),{replace:(value:string)=>{destination=value}})
    runInNewContext(source,{
      window, location, URL, chrome:{runtime:{getManifest:()=>config}},
      document:{contentType,documentElement:{style},querySelector:()=>({textContent:JSON.stringify(json)})},
      setTimeout:()=>1,clearTimeout:()=>{}
    })
    if (!destination) expect(style.visibility).toBe('')
    return destination
  }
  return {name,config,open}
}

test('拡張機能の対象は国会図書館の IIIF だけで通常版とベータ版の起動先を分ける',()=>{
  for(const beta of [true,false]) {
    const version=beta?'1.2.0-beta.11':'1.2.0'
    const {name,config,open}=unpack(version)
    expect(name).toBe(beta?'himotoku-beta-v1.2.0-beta.11-iiif-ndl.zip':'himotoku-iiif-ndl.zip')
    expect(config.version_name).toBe(version)
    expect(config.version).toBe(beta?'1.2.0.11':'1.2.0')
    expect(config.content_scripts).toEqual([{
      matches:['https://dl.ndl.go.jp/api/iiif/*'],all_frames:false,run_at:'document_start',js:['iiif.js']
    }])
    for(const field of ['permissions','host_permissions','optional_host_permissions','background'])
      expect(config[field]).toBeUndefined()
    const target='https://himotoku.chakkun1121.com/'+(beta?'app-beta':'app')+'/?iiif='
    expect(open(manifest)).toBe(target+encodeURIComponent(url))
    expect(open({'@context':['https://iiif.io/api/presentation/3/context.json'],id:url,type:'Manifest',items:[]},url,'application/ld+json')).toBe(target+encodeURIComponent(url))
    const info=url.replace('manifest.json','info.json')
    expect(open(image,info)).toBe(target+encodeURIComponent(info))
  }
})

test('通常の JSON、埋め込み、クエリ、原文表示では転送しない',()=>{
  const {open}=unpack('1.2.0-beta.1')
  for(const value of [null,{}, {type:'Manifest',items:[]},{...image,width:0},{...manifest,sequences:null}])
    expect(open(value)).toBeUndefined()
  for(const suffix of ['#raw','?token=abc','/other.json'])
    expect(open(manifest,url+suffix)).toBeUndefined()
  expect(open(manifest,url,'text/html')).toBeUndefined()
  expect(open(manifest,url,'application/json',true)).toBeUndefined()
  expect(()=>buildExtension('1.2.0-beta.65536')).toThrow()
})
