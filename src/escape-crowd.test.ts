import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ARRIVED, MET, WALKING, crowdAt, crowdPace, crowdRule, escape, shareOut, type Streets } from './escape-crowd';
import { BANG_NIANG, cellAt, levelsAt, decodeWave, DRY, type Plan, type Wave } from './wave-data';

import { runStreet as street, streetGrid } from './street-frame';
import { classroom } from './classroom';

const raw = gunzipSync(readFileSync('public/data/khao-lak-2004-wave.bin'));
const wave = decodeWave(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
const streets = JSON.parse(readFileSync('public/data/khao-lak-crowd.json', 'utf8')) as Streets;
const sites = (JSON.parse(readFileSync('public/data/khao-lak-plan.json', 'utf8')) as Plan).sites;
const dry: Wave = { ...wave, surface: new Int8Array(wave.surface.length).fill(DRY) };

test('every street node leads downhill in distance to a site, with no loops', () => {
  streets.nodes.forEach(([, , next], i) => assert.ok(next < i, `node ${i}`));
  assert.equal(streets.nodes.length, streets.width.length);
  assert.ok(streets.starts.every(([n, area, gap]) => n < streets.nodes.length && area >= 0 && gap <= 150));
});
test('people are shared exactly and nobody is lost at any moment', () => {
  assert.equal(shareOut(1000, [3, 3, 1, 0]).reduce((a, b) => a + b, 0), 1000);
  const e = escape(streets, wave, 8600, 1.4, crowdRule.people, sites.map(s => s.at));
  for (const c of e.counts) assert.equal(c.arrived + c.walking + c.met + c.inside, crowdRule.people);
  for (let f = 1; f < e.counts.length; f++) assert.ok(e.counts[f].arrived + e.counts[f].atSite >= e.counts[f - 1].arrived + e.counts[f - 1].atSite && e.counts[f].met >= e.counts[f - 1].met);
  for (let p = 0; p < e.people; p += 7) for (let f = 1; f < e.times.length; f++) assert.ok(e.left[f * e.people + p] <= e.left[(f - 1) * e.people + p] + .01, 'nobody walks backwards');
});
test('without water everyone arrives, no faster than their own pace', () => {
  const e = escape(streets, dry, 6700, 1.4), last = e.counts.at(-1)!;
  assert.equal(last.arrived, crowdRule.people);
  for (let p = 0; p < e.people; p += 11) {
    const far = e.left[p], done = e.times.findIndex((_, f) => e.state[f * e.people + p] === ARRIVED);
    assert.ok(e.times[done] - 6700 >= far / 1.4 - crowdRule.snap * 2, `person ${p}`);
  }
});
test('leaving later or walking slower never helps, and late crowds meet the wave', () => {
  const met = (off: number, pace: number) => escape(streets, wave, off, pace).counts.at(-1)!.met;
  assert.equal(met(6700, 1.4) <= met(9000, 1.4), true);
  assert.ok(met(9000, 1.4) <= met(9000, .8));
  assert.ok(met(9400, .8) > 200);
});
test('people waiting at a site that floods are counted as reached', () => {
  const early = (at: [number, number][]) => escape(streets, wave, 6700, 1.4, crowdRule.people, at).counts.at(-1)!;
  const school = sites.findIndex(s => s.id === 'school'), all = early(sites.map(s => s.at));
  assert.ok(sites[school].waterM[0] >= .1); assert.equal(early([]).atSite, 0);
  assert.ok(all.atSite > 1000 && all.met >= all.atSite, JSON.stringify(all));
  // Only the site that floods in the published table may take anyone.
  assert.equal(early(sites.map((s, i): [number, number] => i === school ? [0, 0] : s.at)).atSite, 0);
});
test('a full street slows the crowd and holds back the one behind it', () => {
  assert.equal(crowdPace(.1), 1); assert.ok(crowdPace(2) < .75 && crowdPace(4) < .25);
  const line: Streets = { nodes: Array.from({ length: 12 }, (_, i) => [98.25, 8.67 + i * .00018, i - 1, 0]), width: Array(12).fill(1.5), starts: [[11, 100, 0]] };
  const small = escape(line, dry, 6700, 1.4, 20), big = escape(line, dry, 6700, 1.4, 3000);
  const end = (e: typeof big) => e.times[e.counts.findIndex(c => c.arrived === e.people)] - 6700;
  assert.ok(end(small) < crowdRule.spread + 200); assert.ok(end(big) >= 3000 / (crowdRule.flow * 1.5) * .95, `${end(big)} s`);
  assert.ok(big.counts.some(c => c.slowed > 50));
});
test('drawn people stay on their street and match the counts', () => {
  const e = escape(streets, wave, 8600, .8), out = crowdAt(e, streets, 9705, new Float64Array(e.people * 3)), f = Math.floor((9705 - e.times[0]) / crowdRule.snap);
  let walking = 0, met = 0;
  for (let p = 0; p < e.people; p++) { walking += +(out[p * 3 + 2] === WALKING); met += +(out[p * 3 + 2] === MET); assert.ok(out[p * 3] > 98.22 && out[p * 3] < 98.29); }
  assert.deepEqual([walking, met], [e.counts[f].walking, e.counts[f].met]);
});

test('the street cue shows runners on a connected road and advancing modelled water', () => {
  const grid = streetGrid(wave, streets,street);
  assert.equal(streets.nodes[street.towards][2],street.eye);
  assert.equal(streets.nodes[street.eye][3],1);
  const falls = wave.times[levelsAt(wave,cellAt(wave,...BANG_NIANG)!).findIndex(x=>x<-.1)];
  const run = escape(streets,wave,falls+street.delayMinutes*60,classroom.run,crowdRule.people,sites.map(s=>s.at));
  const at = (t:number) => crowdAt(run,streets,t,new Float64Array(run.people*3));
  const a = at(street.cue), b = at(street.cue+1);
  let moving=0;
  for(let i=0;i<a.length;i+=3){
    const [x,z]=grid.local(a[i],a[i+1]);
    if(a[i+2]!==WALKING || Math.hypot(x,z)>55 || z>0) continue;
    const [u,v]=grid.local(b[i],b[i+1]);
    if(Math.hypot(x-u,z-v)>2) moving++;
  }
  assert.ok(moving>=2);
  const before = Float32Array.from(grid.terrain), after=before.slice();
  grid.water(street.cue,before);
  grid.water(street.cue+10,after);
  assert.ok(after.some((y,i)=>i%3===1 && Math.hypot(after[i-1],after[i+1])<105 &&
    y>grid.terrain[i] && y>before[i]));
  for(let i=0;i<grid.terrain.length;i+=3){
    const [x,y,z]=grid.terrain.slice(i,i+3);
    assert.ok(Math.abs(grid.height(x,z)-y)<1e-6);
  }
  for(const c of run.counts) assert.equal(c.arrived+c.inside+c.met+c.walking,5000);
});

test('the four eye-level cameras face connected streets and illustrative heights never enter map data', async () => {
  const { cameras } = await import('./street-frame');
  const { parseBuildings, buildingRenderHeight } = await import('./buildings');
  const { streetBlocks } = await import('./street-detail');
  const ids = new Set<number>();
  for (const view of cameras) {
    assert.equal(streets.nodes[view.towards][2], view.eye);
    assert.equal(streets.nodes[view.eye][3]+1, view.site);
    assert.ok(!ids.has(view.eye));
    ids.add(view.eye);
    const area = 'khao-lak-' + view.area;
    const pack = parseBuildings(JSON.parse(readFileSync('public/data/buildings-'+area+'.json','utf8')), area);
    const original = JSON.stringify(pack);
    const grid = streetGrid(wave, streets, view);
    const blocks = streetBlocks(pack, grid);
    if (view === cameras[0] || view === cameras[1]) assert.ok(blocks.length > 0);
    for (const block of blocks) {
      const source = pack.features.find(f=>f.properties.osm===block.id)!;
      assert.equal(buildingRenderHeight(source.properties), 0);
      assert.ok(block.rise > 0 && Number.isFinite(block.plinth));
      assert.deepEqual(block.ring,source.geometry.coordinates[0].slice(0,-1).map(([x,y])=>grid.local(x,y)));
    }
    assert.equal(JSON.stringify(pack), original);
  }
});

test('the travelling camera samples the same terrain as the wave without scaling the relief',async()=>{
  const {cameras,walkTrack,surroundings}=await import('./street-frame');
  for(const view of cameras){
    const grid=streetGrid(wave,streets,view);
    const track=walkTrack(grid,streets,view.eye);
    assert.ok(track.length>0 && track.length<=96);
    assert.equal(track.pose(-1,true).d,0);
    assert.equal(track.pose(1000,true).d,track.length);
    assert.equal(track.pose(2,true).d,2.7);
    for(let t=0;t<=80;t+=.5){
      const p=track.pose(t,true);
      assert.ok(Number.isFinite(p.yaw));
      assert.equal(p.y,grid.height(p.x,p.z)+view.height);
      assert.ok(Math.abs(grid.surfaceAt(p.x,p.z,Float32Array.from(grid.terrain))-p.ground)<1e-4);
    }
    const far=surroundings(wave,grid);
    assert.equal(far.indices.length+grid.indices.length,(wave.cols-1)*(wave.rows-1)*6);
    for(let i=0;i<wave.ground.length;i++)assert.equal(far.terrain[3*i+1],wave.ground[i]);
  }
});

test('street poses use selected pace and stop at the end of the mapped segment',async()=>{
  const {walkTrack}=await import('./street-frame');
  const track=walkTrack(streetGrid(wave,streets,street),streets,street.eye);
  assert.equal(track.pose(2,true,3).d,Math.min(track.length,6));
  assert.equal(track.pose(2,true,.8).d,Math.min(track.length,1.6));
  assert.equal(track.pose(200,true,3).d,track.length);
});

test('stopped walkers plant their feet without changing the rendered coordinates',()=>{
  const sample={people:1,times:[0,10,20,30],node:new Int16Array(4),state:new Uint8Array(4).fill(WALKING),
    cost:new Float32Array([30,0]),left:new Float32Array([30,20,20,0]),counts:[]};
  const road:Streets={nodes:[[98,8,1,0],[98,8.0003,-1,0]],width:[4,4],starts:[]};
  for(const [at,expected] of [[5,1],[15,0],[25,2]]){
    const stride=new Float32Array(3);
    const positions=crowdAt(sample,road,at,new Float64Array(3),stride);
    assert.deepEqual(positions,crowdAt(sample,road,at,new Float64Array(3)));
    assert.equal(stride[2],expected);
  }
});
