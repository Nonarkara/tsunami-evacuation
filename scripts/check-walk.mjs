import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader']})
try{
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4198').origin;
assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname) || origin==='https://tsunami.nonarkara.org');
const p=await b.newPage({viewport:{width:390,height:844}})
const errors=[];p.on('pageerror',e=>errors.push(e.message))
for(const lang of ['en','th']){
 await p.goto(origin+'/?lang='+lang+'#wave',{waitUntil:'domcontentloaded'})
 const cam=p.locator('.wave-camera button'),lens=p.locator('.street-eye[data-distance]'),play=p.locator('.wave-play .primary')
 await cam.last().click();await lens.waitFor({timeout:60000})
 await p.waitForTimeout(650)
 const photo=async name=>process.env.STREET_SHOTS && p.screenshot({path:process.env.STREET_SHOTS+'/'+lang+'-'+name+'.jpg',quality:92})
 await photo('before')
 const walk=p.locator('.street-walk')
 await walk.click()
 await p.waitForFunction(()=>Number(document.querySelector('.street-eye')?.dataset.distance)>1)
 await play.click()
 const dist=await lens.getAttribute('data-distance')
 await p.waitForTimeout(450)
 assert.equal(await lens.getAttribute('data-distance'),dist)
 await photo('walk')
 const ground=await lens.getAttribute('data-ground')
 assert.ok(ground && Number.isFinite(Number(ground)))
 assert.ok(await p.locator('.wave-camera > span').innerText().then(text=>text.includes('≈'+Math.round(Number(ground)))))
 console.log(lang,dist,ground)
 await lens.press('ArrowLeft')
 await p.setViewportSize({width:1024,height:768})
 await p.waitForTimeout(550)
 await photo('hills')
 await walk.click()
 await p.waitForFunction(()=>document.querySelector('.street-eye')?.dataset.distance==='0.00')
 await p.setViewportSize({width:390,height:844})
 await cam.first().click()
}
assert.deepEqual(errors,[])
console.log('WALK_PASS')
}finally{await b.close()}})()
