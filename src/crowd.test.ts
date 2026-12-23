import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate, frame, distance, arrivalBy, crowdAlong, crowdAlongPeak, crowdHistory, paceFactors, slopePace, waterScreen, elevation, type RouteData, type TerrainGrid } from './crowd';
const routes: RouteData = JSON.parse(readFileSync(new URL('../public/data/rehearsal-routes.json', import.meta.url), 'utf8'));
test('crowd counts are conserved across release, queues, movement and completion', () => {
  const model = simulate(routes, 120, 1.4, 1);
  for (const t of [0, 10, 50, 500, 2000, model.duration]) {
    const f = frame(model, t);
    assert.equal(f.arrived + f.queued + f.walking + f.pending, 120);
    assert.equal(f.features.reduce((sum, feature) => sum + Number(feature.properties?.count), 0), 120 - f.arrived);
  }
  assert.equal(frame(model, model.duration).arrived, 120);
});
test('all trajectories follow the source path and never enter before arrival', () => {
  const model = simulate(routes, 90, .8, 2);
  for (const p of model.people) {
    const route = routes.routes[p.route];
    assert.equal(p.legs.length, route.nodeIds.length - 1);
    p.legs.forEach((leg, i) => {
      assert.deepEqual(leg.from, route.coordinates[i]);
      assert.deepEqual(leg.to, route.coordinates[i + 1]);
      assert.ok(leg.enter >= leg.arrival && leg.exit > leg.enter);
      if (i) assert.equal(leg.arrival, p.legs[i - 1].exit);
    });
  }
});
test('narrowing the shared pinch point creates more waiting and later completion', () => {
  const narrow = simulate(routes, 1500, 1.4, 1), wide = simulate(routes, 1500, 1.4, 6);
  assert.ok(narrow.maxQueueWait > wide.maxQueueWait);
  assert.ok(narrow.duration > wide.duration);
});
test('faster input pace reduces free travel time without bypassing service capacity', () => {
  const slow = simulate(routes, 120, .8, 2), fast = simulate(routes, 120, 2.4, 2);
  assert.ok(fast.duration < slow.duration);
  const entries = fast.people.flatMap(p => p.legs.filter(l => l.edge === fast.bottleneck).map(l => l.enter)).sort((a,b) => a-b);
  for (let i = 1; i < entries.length; i++) assert.ok(entries[i] - entries[i-1] >= 1/2.4 - 1e-7);
});
test('terrain screening excludes disconnected depressions and out-of-grid samples', () => {
  const g: TerrainGrid = { w: 4, h: 3, west: 0, east: 3, north: 2, south: 0, source: 'test', accessed: 'test', heights: [0,10,10,10, 0,10,0,10, 0,10,10,10] };
  const f = waterScreen(g, 1);
  assert.equal(f.features.length, 3);
  assert.equal(elevation(g, [2,1]), 0);
  assert.equal(elevation(g, [9,9]), null);
});
test('source routes share a downstream network and retain OSM way provenance', () => {
  assert.equal(routes.routes.length, 3);
  for (const r of routes.routes) {
    assert.equal(r.osmWays.length, r.nodeIds.length-1);
    assert.deepEqual(r.coordinates.at(-1), routes.destination);
    assert.ok(r.osmWays.every(id => /^\d+$/.test(id)));
  }
});

test('waiting people are totals at exact model nodes, never an invented crowd footprint', () => {
  const model = simulate(routes, 5000, 1.4, 1);
  const f = frame(model, 4416);
  assert.equal(f.queued, 2799);
  assert.equal(f.walking, 729);
  assert.equal(f.arrived, 1472);
  const groups = f.features.filter(p => p.properties?.status !== 'walking');
  assert.ok(groups.length > 0 && groups.length < f.queued);
  const ids = new Set<string>();
  for (const g of groups) {
    const key = `${g.properties?.status}:${g.properties?.edge}`;
    assert.ok(!ids.has(key)); ids.add(key);
    const leg = model.people.find(p => p.legs.some(l => l.edge === g.properties?.edge))!.legs.find(l => l.edge === g.properties?.edge)!;
    assert.deepEqual(g.geometry.coordinates, leg.from);
  }
  assert.equal(f.features.reduce((sum, p) => sum + Number(p.properties?.count), 0) + f.arrived, 5000);
});
test('moving points remain exactly on their modeled road segment', () => {
  const model = simulate(routes, 120, 1.4, 1), time = 400;
  const f = frame(model, time);
  for (const p of f.features.filter(p => p.properties?.status === 'walking')) {
    const person = model.people[Number(p.properties?.person)];
    const leg = person.legs.find(l => l.enter <= time && time < l.exit)!;
    const t = (time - leg.enter) / (leg.exit - leg.enter);
    assert.deepEqual(p.geometry.coordinates, [leg.from[0] + (leg.to[0] - leg.from[0]) * t, leg.from[1] + (leg.to[1] - leg.from[1]) * t]);
  }
});
test('runners are a counted, spread subset that moves faster and breaks no conservation', () => {
  const model = simulate(routes, 400, 1.4, 2, 0, { count: 100, speed: 3 });
  assert.equal(model.runCount, 100);
  assert.equal(model.people.filter(p => p.run).length, 100);
  assert.equal(model.people.filter(p => p.speed === 3).length, 100);
  assert.equal(model.people.filter(p => !p.run && p.speed === 1.4).length, 300);
  // Runners are spread through the release order, not bunched at the end.
  const firstHalf = model.people.slice(0, 200).filter(p => p.run).length;
  assert.ok(firstHalf > 30 && firstHalf < 70, `runners bunched: ${firstHalf} in the first half`);
  // A runner covers the same leg in less time than a walker released at the same moment.
  const runner = model.people.find(p => p.run)!;
  const walker = model.people.find(p => !p.run && p.legs[0].arrival === runner.legs[0].arrival)!;
  assert.ok(runner.legs[0].exit - runner.legs[0].enter < walker.legs[0].exit - walker.legs[0].enter);
  for (const t of [0, 50, 500, 2000, model.duration]) {
    const f = frame(model, t);
    assert.equal(f.arrived + f.queued + f.walking + f.pending, 400);
    assert.equal(f.features.reduce((sum, feature) => sum + Number(feature.properties?.count), 0), 400 - f.arrived);
  }
});
test('a run pace slower than the walking pace is refused rather than silently applied', () => {
  assert.throws(() => simulate(routes, 100, 1.4, 2, 0, { count: 10, speed: 1.0 }), /Run pace must be faster/);
  assert.equal(simulate(routes, 100, 1.4, 2, 0, { count: 0, speed: 3 }).runCount, 0);
});
function linkVisits(model: ReturnType<typeof simulate>) {
  const byEdge = new Map<string, { arrival: number; enter: number; exit: number; id: number }[]>();
  for (const person of model.people) for (const leg of person.legs) {
    const visits = byEdge.get(leg.edge) ?? [];
    visits.push({ arrival: leg.arrival, enter: leg.enter, exit: leg.exit, id: person.id });
    byEdge.set(leg.edge, visits);
  }
  return byEdge;
}

function exitOrderInversions(visits: { enter: number; exit: number; id: number }[]) {
  const ordered = [...visits].sort((a, b) => a.enter - b.enter || a.id - b.id);
  let inversions = 0;
  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      if (ordered[i].exit > ordered[j].exit + 1e-9) inversions++;
    }
  }
  return inversions;
}

test('admission stays in arrival order for the default and wide classroom fixtures', () => {
  const fixtures = [
    { count: 1500, pace: 1.4, width: 2, runners: 375, pinchInversions: 0 },
    { count: 5000, pace: 2.4, width: 6, runners: 2500, pinchInversions: 4853 },
  ];
  for (const { count, pace, width, runners, pinchInversions } of fixtures) {
    const model = simulate(routes, count, pace, width, 0, { count: runners, speed: 3 });
    const byEdge = linkVisits(model);
    for (const visits of byEdge.values()) {
      const byArrival = [...visits].sort((a, b) => a.arrival - b.arrival || a.id - b.id);
      for (let i = 1; i < byArrival.length; i++) {
        assert.ok(byArrival[i].enter >= byArrival[i - 1].enter - 1e-9, 'admission order inverted');
      }
    }
    const pinch = byEdge.get(model.bottleneck)!;
    assert.equal(pinch.length, count);
    assert.equal(exitOrderInversions(pinch), pinchInversions);
    if (width === 2) {
      const total = [...byEdge.values()].reduce((sum, visits) => sum + exitOrderInversions(visits), 0);
      assert.equal(total, 71634);
    }
  }
});
test('the frame marks which moving agents are running', () => {
  const model = simulate(routes, 120, 1.4, 2, 0, { count: 60, speed: 3 });
  const f = frame(model, 400);
  const moving = f.features.filter(p => p.properties?.status === 'walking');
  assert.ok(moving.length > 0);
  assert.equal(moving.filter(p => p.properties?.run === true).length, f.running);
  assert.equal(moving.filter(p => p.properties?.run !== true).length, f.walking - f.running);
});

const grid: TerrainGrid = JSON.parse(readFileSync(new URL('../public/data/terrain.json', import.meta.url), 'utf8'));
const group = { slow: { count: 150, speed: .8 }, terrain: grid };
test('slope pace is level at zero, slower uphill, never faster than level, and shared by routes', () => {
  assert.equal(slopePace(0), 1);
  assert.equal(slopePace(-.05), 1);
  assert.ok(Math.abs(slopePace(.1) - Math.exp(-.35)) < 1e-12);
  assert.ok(slopePace(-.3) < 1);
  // A plane that climbs 1 m in 10 m to the east: one straight eastward link keeps exp(-0.35) of its pace.
  const metres = distance([98, 0], [98.01, 0]);
  const plane: TerrainGrid = { w: 2, h: 2, west: 98, east: 98.01, north: .01, south: -.01, source: 't', accessed: 't', heights: [0, metres / 10, 0, metres / 10] };
  const line: RouteData = { source: 't', accessed: 't', destination: [98.009, 0], routes: [{ name: 'a', nodeIds: ['1', '2'], coordinates: [[98.001, 0], [98.009, 0]], osmWays: ['1'] }] };
  assert.ok(Math.abs(paceFactors(line, plane).get('1')! - Math.exp(-.35)) < 1e-9);
  assert.equal(paceFactors(line, { ...plane, west: 99, east: 100 }).get('1'), 1);
  // The order of the approaches must not change a shared link.
  const turned = { ...routes, routes: [...routes.routes].reverse() };
  const a = paceFactors(routes, grid), b = paceFactors(turned, grid);
  for (const [edge, factor] of a) assert.ok(Math.abs(factor - b.get(edge)!) < 1e-6, edge);
});
test('climbs delay arrivals and leave the schedule conserved', () => {
  const level = simulate(routes, 1500, 1.4, 2, 0, { count: 375, speed: 3 });
  const model = simulate(routes, 1500, 1.4, 2, 0, { count: 375, speed: 3 }, undefined, group);
  assert.ok(model.duration > level.duration);
  for (const t of [0, 30, 1500, 3000, 5000, model.duration]) {
    const f = frame(model, t);
    assert.equal(f.arrived + f.queued + f.walking + f.pending, 1500);
  }
});
test('slower walkers are an exact share of walkers and never replace a runner', () => {
  const plain = simulate(routes, 1500, 1.4, 2, 0, { count: 375, speed: 3 });
  const model = simulate(routes, 1500, 1.4, 2, 0, { count: 375, speed: 3 }, undefined, group);
  assert.equal(model.people.filter(p => p.slow).length, 150);
  assert.ok(model.people.every(p => !(p.slow && p.run) && p.speed === (p.run ? 3 : p.slow ? .8 : 1.4)));
  assert.deepEqual(model.people.map(p => p.run), plain.people.map(p => p.run));
  assert.deepEqual(routes.routes.map((_, i) => model.people.filter(p => p.slow && p.route === i).length), [50, 50, 50]);
  // Changing one person's pace leaves everyone else as they were.
  const twin = simulate(routes, 1500, 1.4, 2, 0, { count: 375, speed: 3 }, 1, group);
  assert.deepEqual(twin.people.filter(p => p.id !== 1).map(p => p.speed), model.people.filter(p => p.id !== 1).map(p => p.speed));
  assert.throws(() => simulate(routes, 100, .8, 2, 0, undefined, undefined, { slow: { count: 10, speed: .8 } }), /Slower pace/);
});
test('the whole-run history matches the frame at every sample', () => {
  const model = simulate(routes, 500, 1.4, 1, 60, { count: 125, speed: 3 }, undefined, { slow: { count: 50, speed: .8 }, terrain: grid });
  for (const s of crowdHistory(model, 60)) {
    const f = frame(model, s.seconds);
    assert.deepEqual([s.pending, s.walking, s.queued, s.arrived], [f.pending, f.walking, f.queued, f.arrived], String(s.seconds));
  }
});
test('people along a path are counted once, on that path only', () => {
  const model = simulate(routes, 500, 1.4, 1);
  const f = frame(model, 1500), route = routes.routes[1];
  const chainage = [0]; route.coordinates.slice(1).forEach((p, i) => chainage.push(chainage[i] + distance(route.coordinates[i], p)));
  const expected = f.features.filter(x => route.nodeIds.includes(x.properties!.edge) && x.properties!.status !== 'pending').reduce((n, x) => n + x.properties!.count, 0);
  assert.equal(crowdAlong(f.features, route, chainage, 45).reduce((a, b) => a + b, 0), expected);
});

test('approaches that merge near the end agree on the shared slope in any order', () => {
  // East approach is flat; west approach climbs 100 m to the merge; the shared tail is about 110 m.
  const heights = [0, 100, 100, 0, 100, 100];
  const steep: TerrainGrid = { w: 3, h: 2, west: 98, east: 98.02, north: .01, south: -.01, source: 't', accessed: 't', heights };
  const tail = { nodeIds: ['m', 'e'], coordinates: [[98.01, 0], [98.01, .001]] as [number, number][] };
  const make = (id: string, from: number) => ({ name: id, nodeIds: [id, ...tail.nodeIds], coordinates: [[from, 0], ...tail.coordinates] as [number, number][], osmWays: ['1'] });
  const [a, b] = [make('w', 98.001), make('x', 98.019)];
  const base = { source: 't', accessed: 't', destination: [98.01, .001] as [number, number] };
  assert.ok(paceFactors({ ...base, routes: [a, b] }, steep).get('w')! < 1);
  assert.equal(paceFactors({ ...base, routes: [a, b] }, steep).get('m'), paceFactors({ ...base, routes: [b, a] }, steep).get('m'));
});
test('the people-per-100 m scale is never below what the chart can show', () => {
  for (const [count, walk, width] of [[1500, 1.4, 2], [5000, 2.4, 6]]) {
    const model = simulate(routes, count, walk, width, 0, { count: count / 4, speed: 3 }, undefined, { slow: { count: count / 10, speed: .8 }, terrain: grid });
    for (const route of routes.routes) {
      const chainage = [0]; route.coordinates.slice(1).forEach((p, i) => chainage.push(chainage[i] + distance(route.coordinates[i], p)));
      const bins = Math.round(chainage.at(-1)! / 100), peak = crowdAlongPeak(model, route, chainage, bins);
      let seen = 0;
      for (let i = 0; i <= 400; i++) seen = Math.max(seen, ...crowdAlong(frame(model, model.duration * i / 400).features, route, chainage, bins));
      assert.ok(peak >= seen && peak <= seen * 1.25, `${count} ${route.name}: ${peak} against ${seen}`);
    }
  }
});
test('a narrower pinch delays most of the group even when a slower walker is last', () => {
  const at = (width: number) => simulate(routes, 1500, 1.4, width, 0, { count: 375, speed: 3 }, undefined, group).people;
  assert.ok(arrivalBy(at(1), .9) > arrivalBy(at(2), .9) + 120);
  assert.equal(Math.round(arrivalBy(at(1), 1)), Math.round(arrivalBy(at(2), 1)));
});
