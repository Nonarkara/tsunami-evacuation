import assert from 'node:assert/strict';
import { streetBrowser } from './street-browser.mjs';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4201').origin;
assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || origin==='https://tsunami.nonarkara.org');
const browser = await streetBrowser();
try {
  for (const dpr of [1,2,3]) {
    const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:dpr});
    const dem = [];
    page.on('request',request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/data/dem/')) dem.push(path);
    });
    await page.goto(origin+'/?lang=en#explore',{waitUntil:'domcontentloaded'});
    const canvas = page.locator('.terrain-stage canvas.maplibregl-canvas').first();
    await canvas.waitFor({timeout:60000});
    const play = page.locator('.classroom-start .rehearsal-play');
    await play.waitFor({timeout:60000});
    await page.waitForTimeout(3000);
    if (process.env.SCALE_SHOTS) await canvas.screenshot({path:process.env.SCALE_SHOTS+dpr+'.png',scale:'css'});
    await play.click();
    const result = await canvas.evaluate(async el => {
      const times = [];
      let prev;
      for (let i=0; i<46; i++) {
        const now = await new Promise(resolve=>requestAnimationFrame(resolve));
        if (prev !== undefined) times.push(now-prev);
        prev = now;
      }
      times.sort((a,b)=>a-b);
      const gl = el.getContext('webgl2') || el.getContext('webgl');
      const width=gl.drawingBufferWidth, height=gl.drawingBufferHeight;
      return {width,height,pixels:width*height,cssWidth:el.clientWidth,medianMs:+times[22].toFixed(1),p95Ms:+times[42].toFixed(1)};
    });
    console.log(JSON.stringify({dpr,...result,demRequests:dem.length,uniqueDEM:new Set(dem).size}));
    if (!process.argv.includes('--baseline')) assert.ok(Math.abs(result.width-result.cssWidth*Math.min(2,dpr))<=1);
    await page.close();
  }
} finally { await browser.close(); }
