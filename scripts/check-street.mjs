/** Local preview or the canonical public deployment. Uses playwright-core and the same CHROME setting as Non-Slop. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:4198');
const local=['localhost','127.0.0.1'].includes(origin.hostname);
assert.ok(local || origin.origin==='https://tsunami.nonarkara.org');
const browser = await chromium.launch({executablePath:process.env.CHROME, args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({reducedMotion:'reduce'});
  const failures=[];
  page.on('pageerror',err=>failures.push(err.message));
  const buttons=page.locator('.wave-camera button');
  const visible = () => buttons.evaluateAll(items=>items.every(item=>{
    const r=item.getBoundingClientRect();
    return r.top>=0 && r.bottom<=innerHeight && r.right<=innerWidth &&
      item.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  for(const lang of ['en','th']){
    await page.goto(new URL('/?lang='+lang+'#wave',origin).href,{waitUntil:'domcontentloaded'});
    await buttons.first().waitFor();
    assert.ok(await visible());
    // Restore the original overlap in isolation. The same check must reject it.
    if(local){
    const bad=await page.addStyleTag({content:'.wave-stage .wave-map{position:absolute;grid-area:auto;inset:0;z-index:5}'});
    assert.equal(await visible(),false);
    await bad.evaluate(el=>el.remove());
    }
    await page.setViewportSize({width:390,height:844});
    const misses = await page.locator('.soonami-masthead :is(a,button,select):visible').evaluateAll(controls =>
      controls.filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width<44 || r.height<44 || ![.1,.5,.9].every(x=>el.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height/2)));
      }).map(el=>[el.outerHTML.slice(0,95),el.getBoundingClientRect().width]));
    assert.deepEqual(misses, [], lang + ' 390px masthead targets ' + JSON.stringify(misses));
    await page.locator('.wave-faces .wave-sources').click();
    await page.locator('dialog[open] [data-line=arrow]').waitFor();
    await page.keyboard.press('Escape');
    await buttons.last().click();
    const lens=page.locator('.street-eye[data-moving]');
    await lens.waitFor({timeout:60000});
    assert.ok(Number(await lens.getAttribute('data-moving'))>0);
    assert.ok(Number(await lens.getAttribute('data-buildings'))>0);
    assert.match(await page.locator('.wave-clock small').innerText(),/Illustrative heights|ความสูงอาคารสมมติ/);
    if(process.env.STREET_SHOTS){
      await page.waitForTimeout(750);
      await page.screenshot({path:process.env.STREET_SHOTS+'/'+lang+'-street.jpg',quality:92});
    }
    const slider=page.locator('.wave-tide input');
    const time=await slider.inputValue();
    await page.locator('.wave-play button').click();
    await page.waitForFunction(t=>document.querySelector('.wave-tide input').value!==t,time);
    await page.locator('.wave-play button').click();
    const paused=await slider.inputValue();
    for(const [width,height] of [[320,700],[390,600],[390,844],[667,375],[759,740],[761,740],[768,900],[1024,768],[1099,720],[1101,720],[1169,674],[1280,720],[1440,900],[1920,1080]]){
      await page.setViewportSize({width,height});
      assert.ok(await visible(),lang+' '+width+' camera controls');
      const fit=await page.evaluate(()=>{
        const box=s=>document.querySelector(s).getBoundingClientRect();
        const stage=box('.street-eye'), bar=box('.wave-camera');
        return stage.height>=180 && stage.top<=44 && stage.bottom<=bar.top+1 &&
          box('.wave-count').bottom<=box('.wave-safety').top+1 &&
          document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight;
      });
      if ([320,390,667,1024,1440].includes(width) && process.env.STREET_SHOTS) {
        await page.waitForTimeout(300);
        await page.screenshot({path:process.env.STREET_SHOTS+'/final-'+lang+width+'x'+height+'.jpg',quality:90,timeout:60000});
      }
      console.log(lang,width,height,fit);
      assert.ok(fit,lang+' '+width+'×'+height+' geometry');
    }
    await buttons.nth(1).click();
    await lens.waitFor();
    await page.locator('.wave-camera > span').filter({hasText:/Camera underwater|กล้องอยู่ใต้น้ำ/}).waitFor();
    if(process.env.STREET_SHOTS)
      await page.screenshot({path:process.env.STREET_SHOTS+'/'+lang+'-submerged.jpg',quality:90});
    await lens.press('ArrowLeft');
    await buttons.nth(1).click();
    await lens.waitFor();
    await page.locator('.wave-camera > span').filter({hasText:/Drag|ลาก/}).waitFor();
    await buttons.first().click();
    assert.equal(await slider.inputValue(),paused);
    assert.ok(await visible());
  }
  await page.evaluate(()=>{location.hash='ddpm';});
  await page.locator('.ddpm-panel').waitFor();
  await page.evaluate(()=>{location.hash='wave';});
  await buttons.first().waitFor();
  assert.deepEqual(failures,[]);
  console.log('STREET_PASS',origin.origin,'two languages, 14 sizes, playback, switch', local?'and overlap mutation':'');
}finally{await browser.close();}
