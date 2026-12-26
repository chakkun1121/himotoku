import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export async function testArchiveFiles({page,click,shown,find,selectFormat}, origin, file) {
  await page.goto(origin+'/app/')
  await page.evaluate(()=>{
    const form = document.createElement('form')
    form.action='/share'
    form.method='post'
    form.enctype='multipart/form-data'
    const input = document.createElement('input')
    input.name='images'
    input.type='file'
    form.append(input)
    document.body.append(form)
  })
  await find('input[name=images]').setInputFiles(file)
  await page.evaluate(()=>document.querySelector('input[name=images]').form.submit())
  await shown('.reading')
  assert.equal(page.url(),origin+'/app/')
  assert.match(await page.title(), /scroll\.png/)
  await click('nav .open')
  // One uncompressed 16-bit grayscale strip, larger than the scanline budget.
  const raw=Buffer.alloc(128+1024*720*2,95)
  raw.fill(0,0,128)
  raw.set([73,73,42,0,8,0,0,0,9])
  for(const [i,[tag,value]] of [[256,1024],[257,720],[258,16],[259,1],[262,1],[273,128],[277,1],[278,720],[279,raw.length-128]].entries()){
    const offset=10+i*12
    raw.writeUInt16LE(tag,offset)
    raw.writeUInt16LE([273,279].includes(tag)?4:3,offset+2)
    raw.writeUInt32LE(1,offset+4)
    raw.writeUInt32LE(value,offset+8)
  }
  const pickGray=page.waitForEvent('filechooser')
  await click('.local-file')
  await (await pickGray).setFiles({name:'gray.TIFF',mimeType:'',buffer:raw})
  await page.waitForFunction(()=>document.title.includes('gray.TIFF'))
  await page.waitForFunction(()=>{
    const c=document.querySelector('canvas')
    return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===95
  })
  await click('nav .open')
  const pickTiff=page.waitForEvent('filechooser')
  await click('.local-file')
  await (await pickTiff).setFiles({name:'green.tif',mimeType:'image/tiff',buffer:readFileSync('tests/fixtures/green.tif')})
  await page.waitForFunction(()=>document.title.includes('green.tif'))
  await page.waitForFunction(()=>{
    const c=document.querySelector('canvas')
    return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]===180
  })
  async function pickArchive(name,mimeType,buffer){
    await click('nav .open')
    const picking=page.waitForEvent('filechooser')
    await click('.local-file')
    await (await picking).setFiles({name,mimeType,buffer})
    await page.waitForFunction(name=>document.title.includes(name),name)
    await page.waitForFunction(()=>{
      const c=document.querySelector('canvas')
      return Math.abs(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]-180)<5
    })
  }
  await pickArchive('green.btf','',readFileSync('tests/fixtures/green.btf'))
  await pickArchive('green.JXL','',readFileSync('tests/fixtures/green.jxl'))
  await pickArchive('green.JP2','',readFileSync('tests/fixtures/green.jp2'))
  await page.evaluate(()=>{
    HTMLAnchorElement.prototype.click=async function(){
      const blob=await (await fetch(this.href)).blob()
      window.jp2Result={name:this.download,type:blob.type,bytes:Array.from(new Uint8Array(await blob.arrayBuffer()))}
    }
  })
  for(const [ext,lossless] of [['jp2',true],['j2k',false],['jxl',true],['jxl',false],['bmp',true]]){
    await click('.saving')
    await selectFormat(ext)
    if(ext!=='bmp' && (await find('.jp2Mode').textContent()==='可逆')!==lossless)await click('.jp2Mode')
    assert.equal(await find('.quality').isVisible(),!lossless)
    await page.evaluate(()=>{window.jp2Result=null})
    await click('.all')
    await page.waitForFunction(()=>!!window.jp2Result)
    const data=await page.evaluate(()=>window.jp2Result)
    assert.equal(data.name,'himotoku.'+ext)
    const bytes=Buffer.from(data.bytes)
    const cod=bytes.indexOf(Buffer.from([255,82]))
    if(ext==='jxl')assert.equal(data.type,'image/jxl')
    else if(ext==='bmp')assert.equal(bytes.toString('ascii',0,2),'BM')
    else {
      assert(cod>0)
      assert.equal(bytes[cod+13],Number(lossless))
    }
    await pickArchive('again-'+lossless+'.'+ext,data.type,bytes)
  }
  console.log('OK  オフラインのBigTIFF表示・JP2可逆・J2K非可逆・JXL両方式・BMPの保存と再表示')
}
