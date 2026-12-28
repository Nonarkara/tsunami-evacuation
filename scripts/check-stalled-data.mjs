import assert from 'node:assert/strict';
import { streetBrowser } from './street-browser.mjs';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4199').origin;
assert.ok(origin === 'https://tsunami.nonarkara.org' || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const browser = await streetBrowser();
try {
  for (const [tab,file,retry,ready] of [
    ['explore','rehearsal-routes.json','Retry data','.classroom-start .rehearsal-play'],
    ['wave','khao-lak-2004-wave.bin','Try again','.wave-play button.primary:enabled']
  ]) {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.addInitScript(name => {
      const original = window.fetch;
      let stalled = false;
      window.fetch = (input, options) => {
        if (!stalled && String(input).endsWith(name)) {
          stalled = true;
          return new Promise((_,reject) => {
            options.signal.addEventListener('abort',() => reject(options.signal.reason),{once:true});
          });
        }
        return original(input,options);
      };
    }, file);
    await page.goto(origin+'/?lang=en#'+tab,{waitUntil:'domcontentloaded'});
    const action = page.getByRole('button',{name:retry,exact:true});
    await action.waitFor({timeout:90000});
    await action.click();
    await page.locator(ready).first().waitFor({state:'attached',timeout:45000});
    await action.waitFor({state:'hidden'});
    console.log('RETRY_PASS',tab);
    await page.close();
  }
} finally { await browser.close(); }
