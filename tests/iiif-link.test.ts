import {test,expect} from 'bun:test'
import {appLink,readAppLink,takeIIIF,webBeta} from '../packages/file-launch/iiif-link'

const source='https://example.org/a%20b/manifest.json?filter=a+b&name=%E7%B5%B5#page'
test('通常版とベータ版のリンクは相互に受理せず、内側のURLを一度だけ復号',()=>{
  for(const [path,beta] of [['/app/',false],['/app-beta/',true],['/app-beta/index.html',true],['/app/?test=app-beta',false]] as const){
    const link=appLink(webBeta(path),source)
    expect(link.startsWith(beta?'himotoku-beta://open?':'himotoku://open?')).toBe(true)
    expect(readAppLink(link,beta)).toBe(source)
    expect(()=>readAppLink(link,!beta)).toThrow()
    expect(readAppLink(appLink(beta),beta)).toBeUndefined()
  }
})
test('IIIFの入力ではファイル・スクリプト・認証情報や別のホストを拒否',()=>{
  for(const bad of ['file:///tmp/a','javascript:alert(1)','https://user:pass@a.test/','data:,','himotoku://open']){
    expect(()=>appLink(false,bad)).toThrow()
    expect(()=>readAppLink('himotoku://open?iiif='+encodeURIComponent(bad),false)).toThrow()
  }
  expect(()=>readAppLink('himotoku://other',false)).toThrow()
})
test('履歴の他の情報を残して起動パラメータだけ削除',()=>{
  const state={index:2}
  const location={href:'https://a.test/app/?iiif='+encodeURIComponent(source)+'&keep=1#x'}
  const history={state,replaceState(data:object,_title:string,url:URL){
    expect(data).toBe(state)
    location.href=url.href
  }}
  const host={location,history} as unknown as Window
  expect(takeIIIF(host)).toBe(source)
  expect(location.href).toBe('https://a.test/app/?keep=1#x')
  expect(takeIIIF(host)).toBeNull()
})
