import assert from 'node:assert/strict';
import { streetBrowser } from './street-browser.mjs';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4198').origin;
assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || origin === 'https://tsunami.nonarkara.org');
const browser = await streetBrowser();
try {
  for (const lang of ['en','th']) {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const url = origin + '/?lang=' + lang;
    await page.route('**/assets/ResearchSection-*.js', route => route.abort());
    await page.goto(url + '#prepare', {waitUntil:'domcontentloaded'});
    const field = page.locator('#plan-form input').first();
    await field.fill('Draft stays here');
    for (const tab of ['prepare','research','drill','wave','ddpm','explore','prepare']) {
      await page.evaluate(tab => { location.hash = tab; }, tab);
      const main = page.locator('main[data-page="'+tab+'"]');
      await main.waitFor();
      if (tab === 'research') {
        await main.locator('.panel-recovery [role=alert]').waitFor();
        const retry = main.locator('.panel-recovery a');
        assert.equal(await retry.getAttribute('target'),'_blank');
        assert.equal(await retry.getAttribute('href'),page.url());
        for (const [width,height] of [[390,844],[1024,768],[1440,900],[667,375]]) {
          await page.setViewportSize({width,height});
          await page.waitForTimeout(300);
          const box = await retry.boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width &&
            box.y + box.height <= height && box.height >= 44, JSON.stringify({width,height,box}));
          await retry.click({trial:true,timeout:5000});
          if (process.env.RECOVERY_SHOTS) await page.screenshot({path:process.env.RECOVERY_SHOTS+'/recovery-'+lang+width+'.png'});
        }
        await page.setViewportSize({width:390,height:844});
        assert.equal(await main.locator('.panel-recovery').getAttribute('lang'),lang);
        const opened = page.context().waitForEvent('page');
        await retry.press('Enter');
        const fresh = await opened;
        await fresh.locator('.research-dossier').waitFor({state:'attached'});
        assert.equal(await fresh.evaluate(() => window.opener === null),true);
        await fresh.close();
        await page.bringToFront();
      }
      const href = page.url();
      await page.locator('.skip').press('Enter');
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(page.url(),href);
      assert.ok(await main.evaluate(el => el === document.activeElement));
    }
    assert.equal(await field.inputValue(),'Draft stays here');
    await page.close();
    console.log('PANEL_RECOVERY_PASS',lang);
  }
} finally { await browser.close(); }
