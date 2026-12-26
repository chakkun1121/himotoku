import {setTimeout as delay} from 'node:timers/promises'

export async function mockService(page) {
  const tile = Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=256
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#176535'
    ctx.fillRect(0,0,256,256)
    return canvas.toDataURL().split(',')[1]
  }),'base64')
  const pages=18
  const base='https://iiif.example.org/'
  const calls=[]
  // Updated by both the request handler and the navigation/resize tests.
  const service={base,pages,calls,manifests:0,hold:false}
  await page.route(base+'**',async route=>{
    const path=route.request().url().slice(base.length)
    const headers={'access-control-allow-origin':'*'}
    if (path==='manifest.json') {
      service.manifests++
      const items=Array.from({length:pages},(_,i)=>({width:256,height:256,
        items:[{items:[{body:{width:256,height:256,service:[{id:base+i}]}}]}]}))
      return route.fulfill({headers,json:{items,label:{ja:['試験絵巻']},
        requiredStatement:{value:{ja:['<b>試験資料館</b>']}},rights:base+'rights'}})
    }
    if (path.endsWith('/info.json'))
      return route.fulfill({headers,json:{width:256,height:256,tiles:[{width:256,scaleFactors:[1]}]}})
    calls.push(path)
    if (service.hold) await delay(400)
    return route.fulfill({headers,body:tile,contentType:'image/png'})
  })
  return service
}
