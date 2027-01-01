import assert from 'node:assert/strict';
import { streetBrowser } from './street-browser.mjs';

const { origin, hostname } = new URL(process.argv[2] || 'http://127.0.0.1:4198');
assert.ok(['localhost', '127.0.0.1'].includes(hostname) || origin === 'https://tsunami.nonarkara.org');
const browser = await streetBrowser();
try {
  const page = await browser.newPage({hasTouch: true, viewport: {width: 390, height: 844}});
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  for (const lang of ['th', 'en']) {
    await page.goto(origin + '/?lang=' + lang + '#explore', {waitUntil:'domcontentloaded'});
    await page.locator('.terrain-rehearsal[data-state=ready]').waitFor({timeout:45000});
    await page.locator('.classroom-console .rehearsal-play').waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const [width,height] of [[390,844],[393,852],[395,844],[396,844],[414,896],[430,932],[412,820],[375,812],[360,740],[320,700],[320,552],[320,568],[320,820],[360,640],[375,667],[390,600],[390,749],[390,750],[390,860],[372,812]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(400);
      const measure = () => page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const map = rect('.terrain-stage');
        const header = rect('.soonami-masthead');
        const selectors = [
          '.soonami-masthead :is(button,a,select)', '.maplibregl-ctrl-group button',
          '.terrain-caption :is(button,a)', '.classroom-console :is(button,input,select)',
          '.source-footer :is(button,a)'
        ];
        const misses = [], small = [], areas = [];
        for (const element of document.querySelectorAll(selectors.join(','))) {
          const r = element.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(element).visibility === 'hidden') continue;
          const label = element.getAttribute('aria-label') || element.className || element.textContent;
          for (const [other, box] of areas) {
            if (Math.min(r.right, box.right) - Math.max(r.left, box.left) > 1 &&
                Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) > 1) {
              misses.push([label, other, 'overlap']);
            }
          }
          areas.push([label, r]);
          const hit = (x,y) => element.contains(document.elementFromPoint(x,y));
          const x = r.left + r.width/2, y = r.top + r.height/2;
          if (r.left < -0.5 || r.right > innerWidth+0.5 || r.bottom > innerHeight+0.5 || !hit(x,y) ||
              (element.closest('header') && (!hit(x,r.bottom-2) || r.bottom > map.top+0.5))) misses.push(label);
          if (r.width < 44 || r.height < 44) small.push(label);
        }
        const more = document.querySelector('.banner-overflow');
        const button = more.getBoundingClientRect();
        for (const x of [button.left+2,button.right-2]) {
          for (const y of [button.top+2,button.bottom-2]) {
            if (!more.contains(document.elementFromPoint(x,y))) misses.push('More corner');
          }
        }
        return {more:[button.width,button.height],share: map.width*map.height/(innerWidth*innerHeight), top:map.top, header:header.height, misses, small};
      });
      const report = await measure();
      console.log(lang,width,height,JSON.stringify(report));
      if (width === 390 && height === 844) {
        const cover = await page.evaluateHandle(() => {
          const layer = document.createElement('div');
          Object.assign(layer.style, {position:'fixed', inset:'36px 0 auto', height:'8px', zIndex:2147483647});
          document.body.append(layer);
          return layer;
        });
        try {
          assert.ok((await measure()).misses.length > 0, 'Covered tap strip escaped detection');
        } finally {
          await cover.evaluate(el => el.remove());
          await cover.dispose();
        }
      }
      assert.equal(report.header,36);
      assert.ok(report.top <= 44 && report.share >= 0.60);
      assert.deepEqual(report.misses,[]);
      assert.ok(report.more.every(size => size >= 44), 'More must be at least 44px on both axes');
      assert.deepEqual(report.small,[]);
      assert.equal(await page.locator('.terrain-credits a:visible').count(),3);
      assert.equal(await page.locator('.soonami-masthead .nav-symbol:visible').count(),6);
      if (width === 390 && height === 844 || [320,395,396,414].includes(width)) {
        const button = page.locator('.banner-overflow');
        await button.tap({position:{x:report.more[0]-3,y:41}});
        const dialog = page.locator('dialog[open]').first();
        await dialog.waitFor({timeout:5000});
        // Native Safari menus can ignore a minimum height. Check rendered
        // controls and the space their rows reserve, including wrapped links.
        const issues = await dialog.evaluate(el => {
          const problems = [], boxes = [];
          const flow = el.querySelector('.paged-flow');
          if (flow.scrollWidth > flow.clientWidth + 1) problems.push('horizontal overflow');
          for (const control of el.querySelectorAll('button,select,a')) {
            const r = control.getBoundingClientRect();
            if (!r.width || !r.height || getComputedStyle(control).visibility === 'hidden') continue;
            const name = control.className || control.tagName;
            if (r.width < 44 || r.height < 44) problems.push([name,r.width,r.height]);
            for (const [label,b] of boxes) {
              if (Math.min(r.right,b.right)-Math.max(r.left,b.left)>1 &&
                  Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1) problems.push([name,label,'overlap']);
            }
            boxes.push([name,r]);
          }
          return problems;
        });
        assert.deepEqual(issues,[]);
        if (width < 396) {
          const region = dialog.locator('.dialog-region');
          await region.waitFor({timeout:5000});
          assert.equal(await region.inputValue(),'0');
          assert.ok((await region.boundingBox()).height >= 44);
        }
        if (height < 750) {
          const links = dialog.locator('.compact-sources .source-footer-row > *');
          assert.equal(await links.count(),3);
          for (const link of await links.all()) {
            const box = await link.boundingBox();
            assert.ok(box && box.width >= 44 && box.height >= 44);
          }
          await links.first().tap();
          await page.locator('dialog[open] .source-credit-text').waitFor({timeout:5000});
          await page.keyboard.press('Escape');
        }
        await dialog.locator('.reading-close').first().tap();
        await dialog.waitFor({state:'hidden'});
        if (process.env.MORE_SHOTS && [320,390,395,396].includes(width))
          await page.screenshot({path:process.env.MORE_SHOTS+'/'+lang+width+'.png'});
      }
    }
    await page.setViewportSize({width:390,height:844});
    const more = page.locator('.banner-overflow');
    await more.press('Enter');
    await page.locator('.dialog-region').focus();
    await page.setViewportSize({width:396,height:844});
    await page.locator('dialog[open] .reading-close:focus').waitFor({timeout:5000});
    await page.keyboard.press('Escape');
    await page.locator('.region-picker-wrap select').focus();
    await page.setViewportSize({width:390,height:600});
    await page.locator('.banner-overflow:focus').waitFor({timeout:5000});
    await page.locator('button[data-key=explore]').focus();
    await page.setViewportSize({width:371,height:700});
    await page.locator('.banner-overflow:focus').waitFor({timeout:5000});
    await page.setViewportSize({width:390,height:600});
    const moments = page.locator('.moment-toggle');
    await moments.press('Enter');
    await page.locator('#exercise-moments button:focus').waitFor({timeout:5000});
    await page.keyboard.press('Escape');
    assert.equal(await moments.getAttribute('aria-expanded'), 'false');
    assert.ok(await moments.evaluate(el => el === document.activeElement));
    await moments.tap();
    await page.locator('.classroom-events button').last().tap();
    await page.locator('.moment-toggle').tap();
    await page.locator('.rehearsal-timeline button').tap();
    await page.locator('.manual-trigger').tap();
    await page.locator('.manual-close').tap();
    await page.setViewportSize({width:390,height:844});
  }
  // A missing aerial layer must leave a reachable way back to the 2D map.
  await page.route('https://server.arcgisonline.com/**', route => route.abort());
  await page.setViewportSize({width:320,height:568});
  for (const lang of ['th','en']) {
    await page.goto(origin + '/?lang=' + lang + '&text=large#explore', {waitUntil:'domcontentloaded'});
    const recovery = page.locator('div.terrain-notice');
    await recovery.waitFor({timeout:45000});
    await page.locator('.classroom-start .rehearsal-play').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const controls = recovery.locator('button');
    assert.equal(await controls.count(),2);
    for (const button of await controls.all()) {
      const box = await button.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44);
      await button.tap({trial:true,timeout:5000});
    }
    assert.ok(await recovery.evaluate(el => {
      const a=el.getBoundingClientRect();
      return [...document.querySelectorAll('.terrain-stage .maplibregl-ctrl')].every(ctrl=>{
        const b=ctrl.getBoundingClientRect();
        return a.right<=b.left || a.left>=b.right || a.bottom<=b.top || a.top>=b.bottom;
      });
    }));
    if (process.env.MORE_SHOTS) await page.screenshot({path:process.env.MORE_SHOTS+'/'+lang+'-recovery.png'});
    await controls.last().tap();
    await recovery.waitFor({state:'hidden'});
    console.log('RECOVERY_PASS',lang);
  }
  assert.deepEqual(errors,[]);
  console.log('PHONE_MAP_PASS');
} finally { await browser.close(); }
