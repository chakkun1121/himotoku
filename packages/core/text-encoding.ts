export type Field = {group:string,name:string,value:string,raw?:Uint8Array}
export type Encoding = 'auto'|'utf-8'|'shift_jis'|'euc-jp'|'windows-1252'

export function decodeText(bytes:Uint8Array,encoding:Encoding='auto') {
  if(encoding!=='auto')return new TextDecoder(encoding).decode(bytes)
  for(const charset of ['utf-8','shift_jis','euc-jp','windows-1252']){
    try {return new TextDecoder(charset,{fatal:true}).decode(bytes)} catch { /* try next */ }
  }
  return new TextDecoder().decode(bytes)
}
