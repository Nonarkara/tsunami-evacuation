import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { meetsWater, depthAt, BANG_NIANG, along, between, cellAt, decodeWave, floodedKm2, levelsAt, localTime, type Plan } from './wave-data';

const raw = gunzipSync(readFileSync('public/data/khao-lak-2004-wave.bin'));
const wave = decodeWave(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
const plan = JSON.parse(readFileSync('public/data/khao-lak-plan.json', 'utf8')) as Plan;

test('the sea draws back before the 2004 wave lands, then floods and drains', () => {
  const sea = levelsAt(wave, cellAt(wave, ...BANG_NIANG)!), land = floodedKm2(wave), first = land.findIndex(v => v > .02);
  const low = sea.indexOf(Math.min(...sea)), high = sea.indexOf(Math.max(...sea));
  assert.ok(sea[low] < -4 && sea[low] > wave.ground[cellAt(wave, ...BANG_NIANG)!] + .5 && low < first && first <= high, 'order: fall, landfall, crest');
  assert.ok(wave.times[first] / 60 > 150 && wave.times[first] / 60 < 162, `landfall ${wave.times[first] / 60} min`);
  assert.ok(Math.max(...land) > 4 && Math.max(...land) < 12);
  assert.ok(land.at(-1)! < Math.max(...land));
});
test('frames are in order and water never lies below its own ground on land', () => {
  for (let i = 1; i < wave.times.length; i++) assert.ok(wave.times[i] > wave.times[i - 1]);
  const n = wave.rows * wave.cols; let below = 0;
  for (let i = 0; i < wave.surface.length; i++) { const s = wave.surface[i]; if (s !== -128 && wave.ground[i % n] > 1 && s / 10 < wave.ground[i % n] - 1.5) below++; }
  assert.ok(below / wave.surface.length < .001, `${below} cells`);
  assert.throws(() => decodeWave(new ArrayBuffer(40)));
});
test('time lookup and walkers stay inside their data', () => {
  assert.deepEqual(between(wave, -5), { a: 0, b: 1, t: 0 });
  assert.equal(between(wave, 1e9).t, 1);
  assert.equal(localTime(156 * 60), '10:35');
  assert.deepEqual(along([[98, 8], [98.001, 8]], 1e6), [98.001, 8]);
  assert.equal(cellAt(wave, 0, 0), null);
});
test('every official site and route in the plan is inside the wave area, and routes end at their site', () => {
  for (const s of plan.sites) { assert.ok(cellAt(wave, ...s.at) !== null); assert.ok(s.waterM[1] >= s.waterM[0] && s.within60M[1] >= s.waterM[1]); }
  for (const r of plan.routes) {
    const site = plan.sites.find(s => s.id === r.site)!, end = r.path.at(-1)!;
    assert.ok(Math.hypot((end[0] - site.at[0]) * 109990, (end[1] - site.at[1]) * 111195) < 90, r.site);
    const length = r.path.slice(1).reduce((d, p, i) => d + Math.hypot((p[0] - r.path[i][0]) * 109990, (p[1] - r.path[i][1]) * 111195), 0);
    assert.ok(Math.abs(length / r.lengthM - 1) < .05, `${r.site} ${length} ${r.lengthM}`);
  }
});
test('a slow, late walk meets modelled water, and a walk before the wave does not', () => {
  const met = (start: number, pace: number) => plan.routes.map(r => meetsWater(wave, r.path, r.lengthM, start, pace));
  assert.ok(met(110 * 60, 1.4).every(t => t === undefined));
  const falls = wave.times[levelsAt(wave, cellAt(wave, ...BANG_NIANG)!).findIndex(v => v < -.1)];
  assert.equal(met(falls + 1200, .8).filter(v => v !== undefined).length, 4, 'a depth of exactly 0.1 m counts');
  const late = met(140 * 60, .8), i = late.findIndex(t => t !== undefined);
  assert.ok(i >= 0, 'nobody met the water');
  const r = plan.routes[i], at = along(r.path, (late[i]! - 140 * 60) * .8);
  assert.ok(depthAt(wave, at, late[i]!) >= .1 && depthAt(wave, at, late[i]! - 60) <= depthAt(wave, at, late[i]!) + .5);
});
