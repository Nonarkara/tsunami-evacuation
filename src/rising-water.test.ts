import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { NEVER, decodeGround, reachedAt, type GroundGrid } from './rising-water';
import { contourLevels, heightTile } from './heights';

test('a hollow stays dry until the ridge in front of it is overtopped', () => {
  const g: GroundGrid = { rows: 1, cols: 6, west: 0, south: 0, step: 1, dm: Int16Array.from([-10, 5, 30, 2, 8, 900]) };
  assert.deepEqual([...reachedAt(g)], [0, 5, 30, 30, 30, NEVER]);
});
test('the Khao Lak ground floods more land at each higher level and never below its own height', () => {
  const raw = gunzipSync(readFileSync('public/data/khao-lak-ground.bin')), g = decodeGround(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), at = reachedAt(g);
  at.forEach((v, c) => assert.ok(v >= g.dm[c] || v === NEVER));
  const land = [0, 20, 50, 100, 200].map(l => at.reduce((n, v, c) => n + +(g.dm[c] > 0 && v <= l), 0));
  for (let i = 1; i < land.length; i++) assert.ok(land[i] > land[i - 1]);
  assert.throws(() => decodeGround(new ArrayBuffer(40)));
});
test('height tiles stay local at Khao Lak only, and contour steps get finer with zoom', () => {
  assert.equal(heightTile('khaolak', 13, 6331, 3896), '/data/dem/13/6331/3896.png');
  assert.match(heightTile('khaolak', 13, 6400, 3896), /^https:/); assert.match(heightTile('world', 13, 6331, 3896), /^https:/);
  assert.ok([11, 12, 13, 14].map(z => contourLevels('khaolak', z)[0]).every((v, i, a) => !i || v <= a[i - 1]));
});
