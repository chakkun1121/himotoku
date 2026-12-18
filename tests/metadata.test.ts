import {expect,test} from 'bun:test'
import {decodeText,embeddedFields,fields,originalText,restoreText,toolFields} from '../packages/core/metadata'

function tiff(text:Uint8Array) {
  const data=new Uint8Array(27+text.length)
  data.set([73,73,42,0,8,0,0,0,1,0,14,1,2,0,text.length+1,0,0,0,26])
  data.set(text,26)
  return data
}

test('UTF-8 と Shift-JIS の説明を元の TIFF と JPEG から復元する',async()=>{
  const sjis=Uint8Array.of(0x93,0xfa,0x96,0x7b,0x8c,0xea)
  for(const bytes of [sjis,new TextEncoder().encode('日本語')]){
    const data=tiff(bytes)
    const jpeg=Uint8Array.of(255,216,255,225,0,data.length+8,69,120,105,102,0,0,...data,255,217)
    for(const image of [data,jpeg]){
      const rows=restoreText(await embeddedFields(image),originalText(image))
      expect(rows.filter(x=>x.name==='ImageDescription').map(x=>x.value)).toEqual(['日本語'])
    }
  }
  expect(decodeText(sjis,'utf-8')).not.toBe('日本語')
  expect(decodeText(sjis,'shift_jis')).toBe('日本語')
  expect(originalText(tiff(sjis).subarray(0,20))).toEqual([])
})

test('未知のタグ、重複、ゼロ、真偽値、構造化データを残し、バイナリだけ除く',()=>{
  const rows=toolFields({'XMP-dc:Creator':['甲','乙'],'IFD0:Artist':'甲','IFD0:Copy1:Artist':'乙',
    'XMP:Rights':{ja:'所蔵者',en:'owner'},'EXIF:Unknown':0,'IPTC:Flag':false,
    'IFD1:ThumbnailImage':'(Binary data 8192 bytes, use -b option to extract)'})
  expect(rows.map(x=>x.name)).toEqual(['Creator','Artist','Artist','Rights','Unknown','Flag'])
  expect(rows[3].value).toContain('所蔵者')
  expect(rows[4].value).toBe('0')
  expect(rows[5].value).toBe('false')
  expect(fields('ifd0',{blob:new Uint8Array(10),list:new Uint16Array([1,2])}).map(r=>r.name)).toEqual(['list'])
})
