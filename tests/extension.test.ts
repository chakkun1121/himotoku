import {test, expect} from 'bun:test'
import {runInNewContext} from 'node:vm'
import {unzipSync, strFromU8} from 'fflate'
import {buildExtension} from '../scripts/extension.mjs'

const url = 'https://dl.ndl.go.jp/api/iiif/2541003/manifest.json'
const manifest = {'@context':'http://iiif.io/api/presentation/2/context.json','@type':'sc:Manifest','@id':url,sequences:[]}
const modern = {'@context':[{},'https://iiif.io/api/presentation/3/context.json'],id:url,type:'Manifest',items:[]}
const image = {'@context':'https://iiif.io/api/image/3/context.json',id:url,width:320,height:100}
const image2 = {'@context':'http://iiif.io/api/image/2/context.json','@id':url,width:400,height:120}

function unpack(version:string) {
  const {name, bytes} = buildExtension(version)
  const files = unzipSync(bytes)
  const config = JSON.parse(strFromU8(files['manifest.json']))
  const source = strFromU8(files['iiif.js'])
  function open(json:unknown, href=url, contentType='application/json', frame=false) {
    let destination:string|undefined
    const window = {top:{}}
    if (!frame) window.top = window
    const location = Object.assign(new URL(href),{replace:(value:string)=>{destination=value}})
    function querySelector() {
      if (frame || contentType==='text/html') throw Error('対象外の本文にアクセス')
      return {textContent:typeof json==='string' ? json : JSON.stringify(json)}
    }
    runInNewContext(source,{
      window, location, URL, chrome:{runtime:{getManifest:()=>config}},
      document:{contentType,querySelector}
    })
    return destination
  }
  return {name,config,open}
}

test('拡張機能は全 HTTP(S) の最上位の JSON を調べ、通常版とベータ版を分ける',()=>{
  for(const beta of [true,false]) {
    const version=beta?'1.2.0-beta.11':'1.2.0'
    const {name,config,open}=unpack(version)
    expect(name).toBe(beta?'himotoku-beta-v1.2.0-beta.11-iiif.zip':'himotoku-iiif.zip')
    expect(config.version_name).toBe(version)
    expect(config.version).toBe(beta?'1.2.0.11':'1.2.0')
    expect(config.content_scripts).toEqual([{
      matches:['http://*/*','https://*/*'],all_frames:false,run_at:'document_end',js:['iiif.js']
    }])
    for(const field of ['permissions','host_permissions','optional_host_permissions','background'])
      expect(config[field]).toBeUndefined()
    const target='https://himotoku.chakkun1121.com/'+(beta?'app-beta':'app')+'/?iiif='
    for (const [data,source,mime] of [
      [manifest,url,'application/json'],
      [modern,'https://museum.example/objects/42?lang=ja&id=1','application/ld+json'],
      [image,'http://library.example/x/any.json','application/vnd.example+json; charset=utf-8'],
      [image2,'https://photo.example/metadata','text/json'],
      [manifest,'https://example.org/book','text/plain']
    ] as const) expect(open(data,source+'#section',mime)).toBe(target+encodeURIComponent(source))
  }
})

test('紛らわしい JSON、破損データ、埋め込み、認証情報付き URL と原文表示をそのまま残す',()=>{
  const {open}=unpack('1.2.0-beta.1')
  for(const value of [null,'{oops',{},[manifest],{body:modern},{type:'Manifest',items:[]},
    {...modern,type:'Collection'},{...modern,id:''},{...modern,'@context':manifest['@context']},
    {...image,type:'Canvas'},{...image,width:0},{...image,height:'100'},{...image2,'@id':'data:test'},
    {...manifest,sequences:null},{...manifest,'@context':'https://example.org/context.json'}])
    expect(open(value)).toBeUndefined()
  for(const suffix of ['#raw','?token=abc','?X-Amz-Signature=abc','?access_token=abc'])
    expect(open(manifest,url+suffix)).toBeUndefined()
  expect(open(manifest,'https://user:pass@example.org/m')).toBeUndefined()
  expect(open(manifest,url,'text/html')).toBeUndefined()
  expect(open(manifest,url,'application/json',true)).toBeUndefined()
  expect(()=>buildExtension('1.2.0-beta.65536')).toThrow()
})
