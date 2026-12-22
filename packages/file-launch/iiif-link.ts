import {httpUrl} from '../core/iiif'

// The two Pages builds share an origin. The URL path, not the build label,
// determines which installed application the visitor requested.
export const webBeta=(path:string)=>/^\/app-beta(?:\/|$)/.test(path)
const scheme=(beta:boolean)=>beta?'himotoku-beta':'himotoku'

export function appLink(beta:boolean,source?:string){
  const url=new URL(scheme(beta)+'://open')
  if(source)url.searchParams.set('iiif',httpUrl(source))
  return url.href
}

export function readAppLink(raw:string,beta:boolean){
  const link=new URL(raw)
  if(link.protocol!==scheme(beta)+':'||link.host!=='open'||link.username||link.password||
    (link.pathname&&link.pathname!=='/')||link.hash)throw Error('アプリのリンクが不正です')
  const value=link.searchParams.get('iiif')
  return value===null?undefined:httpUrl(value)
}

export function takeIIIF(host:Pick<Window,'location'|'history'>){
  const url=new URL(host.location.href)
  const source=url.searchParams.get('iiif')
  if(source!==null){
    url.searchParams.delete('iiif')
    host.history.replaceState(host.history.state,'',url)
  }
  return source
}
