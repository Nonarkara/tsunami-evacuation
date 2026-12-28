import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export function checkHeaders(headers, type, hashed = false) {
  assert.match(headers.get('content-type') || '', type, 'Unexpected content type');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  const cache = new Set((headers.get('cache-control') || '').toLowerCase().split(',').map(v => v.trim()));
  if (hashed) {
    assert.ok(cache.has('immutable') && cache.has('max-age=31536000'), 'Hashed bundle cache changed');
  } else {
    assert.ok(!cache.has('immutable') && (cache.has('no-cache') || cache.has('no-store') ||
      (cache.has('max-age=0') && cache.has('must-revalidate'))), 'Mutable content must revalidate');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origin = 'https://tsunami.nonarkara.org';
  async function check(path, type, hashed = false) {
    const response = await fetch(origin + path, {redirect:'error',signal:AbortSignal.timeout(15000)});
    try {
      assert.equal(response.status, type ? 200 : 404, path);
      if (type) checkHeaders(response.headers, type, hashed);
      if (path === '/') return await response.text();
    } finally { if (!response.bodyUsed) await response.body?.cancel(); }
  }
  const html = await check('/', /^text\/html\b/);
  const script = html.match(/src="(\/assets\/index-[\w-]+\.js)"/)?.[1];
  assert.ok(script, 'Missing entry script');
  await check('/?lang=th', /^text\/html\b/);
  await check(script, /^(text|application)\/javascript\b/, true);
  await check('/data/terrain.json', /^application\/json\b/);
  await check('/data/does-not-exist.audit.json');
  console.log('EDGE_PASS', origin, script);
}
