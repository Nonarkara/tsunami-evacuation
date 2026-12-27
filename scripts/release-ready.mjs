import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

// Avoid launching browser captures during a partial rollout. Only retry
// missing or mismatched files. The final receipt gate still rechecks bytes.
export async function waitForRelease(origin, expected, request = fetch, pause = sleep) {
  const pending = new Map(expected);
  const deadline = Date.now() + 90000;
  for (let round = 0; round < 6; round++) {
    let delay = 1000 * 2 ** round;
    for (const [path, bytes] of pending) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      let response;
      try {
        response = await request(origin + path, {
          redirect: 'error', signal: AbortSignal.timeout(Math.min(10000, remaining)),
        });
        if (response.status === 200) {
          if (bytes.equals(Buffer.from(await response.arrayBuffer()))) pending.delete(path);
          continue;
        }
      } catch (error) {
        if (error.name !== 'TimeoutError' && !error.cause?.code) throw error;
        break;
      }
      await response.body?.cancel();
      const status = response.status;
      if (status !== 404 && status !== 429 && status < 500) {
        throw new Error(path + ' returned HTTP ' + status);
      }
      const retry = response.headers.get('retry-after');
      if (retry) {
        const ms = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
        if (Number.isFinite(ms)) delay = Math.max(delay, ms);
      }
      if (status !== 404 || retry) break;
    }
    if (!pending.size) return;
    if (round === 5 || Date.now() + delay >= deadline) break;
    console.warn('Waiting for release files', [...pending.keys()]);
    await pause(delay);
  }
  throw new Error('Release incomplete for ' + [...pending.keys()].join(', '));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = readFileSync('dist/index.html');
  const paths = ['/', '/?lang=en', '/?lang=th', '/?lang=en&lesson=bang-niang-v1'];
  const files = new Map(paths.map(path => [path, html]));
  for (const name of readdirSync('dist/assets').filter(name => /\.(css|js)$/.test(name))) {
    files.set('/assets/' + name, readFileSync('dist/assets/' + name));
  }
  if (files.size === paths.length) throw new Error('Missing build assets');
  await waitForRelease(process.argv[2], files);
  console.log('RELEASE_READY', files.size);
}
