import assert from 'node:assert/strict';
import {streetBrowser} from './street-browser.mjs';
const {origin,hostname}=new URL(process.argv[2]);
assert.ok(['localhost','127.0.0.1'].includes(hostname)||origin==='https://tsunami.nonarkara.org');
const browser=await streetBrowser();
try {
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  for(const lang of ['th','en']){
    const shot=async name=>{
      if(process.env.GUIDE_SHOTS) await page.screenshot({path:process.env.GUIDE_SHOTS+'/'+lang+'-'+name+'.png'});
    };
    await page.goto(origin+'/?lang='+lang+'#wave',{waitUntil:'domcontentloaded'});
    await page.locator('.wave-view[data-ready=true]').waitFor({timeout:90000});
    const clock=page.locator('.replay-clock'), panel=page.locator('dialog.replay-guide[open]');
    const slider=page.locator('.wave-tide input');
    const bearing=Number(await page.locator('.wave-map').getAttribute('data-bearing'));
    await page.locator('.rotate-terrain').tap();
    await page.waitForFunction(b=>Math.abs((Number(document.querySelector('.wave-map').dataset.bearing)-b+360)%360-45)<.01,bearing);
    await page.setViewportSize({width:320,height:552});
    await page.evaluate(()=>document.documentElement.dataset.textSize='large');
    await clock.tap();
    await shot('time');
    await panel.locator('.guide-run').scrollIntoViewIfNeeded();
    await panel.locator('.guide-run').tap({trial:true});
    await panel.locator('header button').tap({trial:true});
    assert.ok(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1 && d.getBoundingClientRect().bottom<=innerHeight));
    await page.keyboard.press('Escape');
    assert.ok(await clock.evaluate(el=>el===document.activeElement));
    await page.evaluate(()=>delete document.documentElement.dataset.textSize);
    await page.setViewportSize({width:390,height:844});
    const times=[];
    for(let i=0;i<4;i++){
      await clock.tap();
      await panel.locator('.guide-jump').nth(i).tap();
      await panel.waitFor({state:'hidden'});
      await page.waitForTimeout(300);
      if(i===1) assert.match(await page.locator('.wave-clock [data-rank="2"]').innerText(),/Sea rising|น้ำขึ้น/);
      times.push(Number(await slider.inputValue()));
    }
    assert.ok(times[0]<times[1]&&times[1]<times[2]&&times[3]>=times[0]);
    await clock.tap();
    await panel.locator('.guide-switch button').nth(1).tap();
    for(const [width,height] of [[320,552],[390,600],[667,375],[1024,768],[1440,900]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(200);
      if(width===390) await shot('sign');
      assert.ok(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().bottom<=innerHeight+1));
    }
    const choice=panel.locator('section .guide-switch button'),feedback=panel.locator('[role=status]');
    await choice.first().tap();
    const incorrect=await feedback.innerText();
    await choice.last().tap();
    assert.notEqual(await feedback.innerText(),incorrect);
    await panel.locator('section > button').tap();
    await choice.first().tap();
    assert.notEqual(await feedback.innerText(),incorrect);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await clock.tap();
    await panel.locator('.guide-run').tap();
    await page.locator('.street-eye[data-moving]').waitFor({timeout:60000});
    await page.locator('.street-walk').tap();
    await page.waitForFunction(()=>Number(document.querySelector('.street-eye').dataset.distance)>1);
    await shot('street');
    await clock.tap();
    await panel.locator('.guide-jump').first().tap();
    await page.locator('.rotate-terrain').waitFor();
    assert.equal(Number(await slider.inputValue()),times[0]);
    console.log('GUIDE_PASS',lang,times);
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
