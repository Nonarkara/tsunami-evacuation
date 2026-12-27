import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForRelease } from './release-ready.mjs';

const expected = new Map([['/', Buffer.from('new')], ['/app.js', Buffer.from('js')]]);
test('retry only stale or missing files', async () => {
  const paths = [];
  const responses = [new Response('old'), new Response(null, {status: 404}),
    new Response('new'), new Response('wrong'), new Response('js')];
  await waitForRelease('', expected, path => {
    paths.push(path);
    return responses.shift();
  }, () => {});
  assert.deepEqual(paths, ['/', '/app.js', '/', '/app.js', '/app.js']);
});
test('stop immediately on denied access', async () => {
  await assert.rejects(waitForRelease('', expected, () => new Response(null, {status: 403})), /403/);
});
test('stop on prolonged rate limiting without further requests', async () => {
  let calls = 0;
  await assert.rejects(waitForRelease('', expected, () => {
    calls++;
    return new Response(null, {status: 429, headers: {'Retry-After': '300'}});
  }), /incomplete/);
  assert.equal(calls, 1);
});
test('permanently stale bytes fail within six attempts', async () => {
  let calls = 0;
  await assert.rejects(waitForRelease('', expected, path => {
    calls++;
    return new Response(path === '/' ? 'old' : 'js');
  }, () => {}), /incomplete for \/$/);
  assert.equal(calls, 7);
});
