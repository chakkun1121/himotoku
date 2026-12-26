import { mockService } from './iiif/service.mjs'
import { testLaunch } from './iiif/launch.mjs'
import { testOverview } from './iiif/overview.mjs'
import { testMotion } from './iiif/motion.mjs'
import { testNdlExample } from './iiif/ndl.mjs'

export async function testIIIF(page,origin) {
  await page.goto(origin+'/app/')
  await page.evaluate(()=>localStorage.setItem('himotoku:minimap','1'))
  await page.reload()
  const service=await mockService(page)
  await testLaunch(page, origin, service)
  const visible=()=>page.evaluate(()=>{
    const c=document.querySelector('.reading > canvas')
    return c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]===255
  })
  await testOverview(page, service, visible)
  await testMotion(page, service, visible)
  await testNdlExample(page, origin, service)
}
