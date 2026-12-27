import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function streetBrowser() {
  const profile = process.env.SOONAMI_TEST_PROFILE;
  if (profile) {
    const endpoint = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').trim();
    const match = /^(\d+)\r?\n(\/devtools\/browser\/[a-f0-9-]+)$/.exec(endpoint);
    if (!match) throw new Error('Unexpected test browser endpoint');
    return chromium.connectOverCDP('ws://127.0.0.1:' + match[1] + match[2]);
  }
  const args = process.env.SOONAMI_METAL === '1'
    ? ['--enable-gpu', '--use-gl=angle', '--use-angle=metal', '--disable-gpu-shader-disk-cache']
    : ['--enable-unsafe-swiftshader'];
  return chromium.launch({ executablePath: process.env.CHROME, args });
}
