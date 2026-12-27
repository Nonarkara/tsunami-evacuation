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
    for (const [width,height] of [[390,844],[430,932],[412,820],[375,812],[360,740],[320,700],[390,600]]) {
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
          if ((r.width < 44 || r.height < 44) && !element.closest('.terrain-credits')) small.push(label);
        }
        return {share: map.width*map.height/(innerWidth*innerHeight), top:map.top, header:header.height, misses, small};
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
      if (width >= 390 && height >= 844) assert.ok(report.small.length <= 1);
    }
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
  assert.deepEqual(errors,[]);
  console.log('PHONE_MAP_PASS');
} finally { await browser.close(); }
