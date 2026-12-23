import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { classroom, classroomFromSearch, classroomLink, classroomRunCode, classroomRunV1, classroomTimeline, eventsThrough, journeyTimes } from './classroom';
import { admissionRate, distance, frame, parseExerciseRoutes, parseTerrainGrid, simulate, type RouteData } from './crowd';

const routes: RouteData = JSON.parse(readFileSync(new URL('../public/data/rehearsal-routes.json', import.meta.url), 'utf8'));

test('a hand-calculated symmetric merge admits the second arrival after one headway', () => {
  const a: [number, number] = [-0.001, 0], b: [number, number] = [0.001, 0];
  const junction: [number, number] = [0, 0], destination: [number, number] = [0, 0.001];
  const network: RouteData = {
    source: 'synthetic test', accessed: '', destination,
    routes: [a, b].map((origin, index) => ({
      name: String(index), nodeIds: [String(index), 'merge', 'end'],
      coordinates: [origin, junction, destination], osmWays: [],
    })),
  };
  const model = simulate(network, 2, 1, 2);
  const travel = distance(a, junction);
  const headway = 1 / admissionRate(2);
  assert.ok(Math.abs(model.people[1].finish - (2 * travel + headway)) < 1e-9);
  const timeline = classroomTimeline(model);
  assert.equal(timeline.firstQueue, travel);
  assert.deepEqual(timeline.peak, { seconds: travel, count: 1 });
  assert.equal(frame(model, timeline.peak.seconds).queued, 1);
  assert.equal(frame(model, timeline.arrivals.at(-1)!).arrived, 2);
});

test('the mixed preset distributes runners across approaches and comparisons hold release slots fixed', () => {
  const plan = { count: classroom.count * classroom.runShare, speed: classroom.run };
  const baseline = simulate(routes, classroom.count, classroom.walk, classroom.width, 0, plan);
  const delayed = simulate(routes, classroom.count, classroom.walk, classroom.width, 60, plan);
  assert.deepEqual(routes.routes.map((_, i) => baseline.people.filter(p => p.route === i && p.run).length), [125, 125, 125]);
  for (const person of baseline.people) {
    const compared = delayed.people[person.id];
    assert.equal(compared.run, person.run);
    assert.equal(compared.route, person.route);
    assert.ok(Math.abs(compared.finish - person.finish - 60) < 1e-8);
  }
  const person = baseline.people[1];
  const twin = simulate(routes, classroom.count, classroom.walk, classroom.width, 0, plan, person.id).people[person.id];
  assert.notEqual(person.speed, twin.speed);
  assert.equal(person.route, twin.route);
  assert.equal(person.legs[0].arrival, twin.legs[0].arrival);
  const journey = journeyTimes(twin);
  assert.ok(Math.abs(journey.release + journey.movement + journey.waiting - journey.finish) < 1e-8);
});

test('the approved all-walk reference retains both width runs', () => {
  const narrow = simulate(routes, 1500, 1.4, 1);
  const wide = simulate(routes, 1500, 1.4, 2);
  assert.deepEqual([narrow.duration, Math.round(narrow.maxQueueWait)], [4440, 781]);
  assert.deepEqual([wide.duration, Math.round(wide.maxQueueWait)], [3815, 275]);
});

test('classroom reference moments preserve the exact schedule and population', () => {
  const model = simulate(routes, 1500, 1.4, 2, 0, { count: 375, speed: 3 });
  const timeline = classroomTimeline(model);
  const early = frame(model, 30);
  assert.deepEqual([early.pending, early.walking - early.running, early.running, early.queued], [897, 452, 150, 1]);
  assert.equal(Math.round(timeline.firstQueue! * 1000), 1221897);
  const atPeak = frame(model, timeline.peak.seconds);
  assert.deepEqual([atPeak.arrived, atPeak.queued, atPeak.walking], [375, 474, 651]);
  assert.equal(eventsThrough(timeline.incoming, timeline.peak.seconds) - eventsThrough(timeline.admitted, timeline.peak.seconds), 474);
  assert.equal(Math.round(timeline.arrivals.at(-1)! * 1000), 3739069);
  assert.equal(model.duration, 3740);
  const wide = simulate(routes, 1500, 1.4, 6, 0, { count: 375, speed: 3 });
  assert.equal(classroomTimeline(wide).firstQueue, undefined);
  assert.equal(Math.round(wide.maxQueueWait * 1000), 15347);
});

test('modified run links round trip only supported settings and versions', () => {
  const old = { count: 500, walk: 2.4, width: 1, runShare: 0.1, slowShare: 0, delay: 60, hills: false, route: 2 };
  for (const settings of [old, { ...old, hills: true }, { ...old, slowShare: 0.25 }]) for (const page of ['explore', 'drill'] as const) {
    const url = new URL(classroomLink('th', page, settings), 'https://example.com/');
    assert.equal(url.hash, '#' + page);
    assert.deepEqual(classroomFromSearch(url.search), { guided: true, run: settings, invalid: false, settings });
  }
  // A link shared before slopes and slower walkers opens the level-ground schedule it was made with.
  assert.deepEqual(classroomFromSearch('?lesson=bang-niang-v1').settings, classroomRunV1);
  assert.equal(classroomRunCode(old), '500,2.4,0.1,1,60,2');
  assert.match(classroomLink('en', 'explore', old), /lesson=bang-niang-v1&run=500/);
  assert.match(classroomLink('en', 'explore', classroomRunV1), /lesson=bang-niang-v1#/);
  assert.match(classroomLink('en', 'explore'), /lesson=bang-niang-v2#/);
  for (const code of ['500,2.4,0.1,0,60,2', '500,,0.1,1,60,2', '500,2.4,0.1,1,60,2,0', '500,2.4,0.1,1,60,3', '500,2.4,0.1,1,60,2,0.3,1', '500,0.8,0.1,1,60,2,0.1,1', '500,2.4,0.1,1,60,2,0,2']) {
    assert.equal(classroomFromSearch('?lesson=bang-niang-v1&run=' + code).invalid, true);
  }
  assert.equal(classroomFromSearch('?lesson=bang-niang-v9').invalid, true);
});

test('exercise snapshots reject malformed geometry and grid dimensions', () => {
  assert.equal(parseExerciseRoutes(routes), routes);
  assert.throws(() => parseExerciseRoutes({ ...routes, routes: [] }), /snapshot/);
  const first = routes.routes[0];
  assert.throws(() => parseExerciseRoutes({ ...routes, routes: [{ ...first, coordinates: first.coordinates.slice(1) }] }), /geometry/);
  const grid = JSON.parse(readFileSync(new URL('../public/data/terrain.json', import.meta.url), 'utf8'));
  assert.equal(parseTerrainGrid(grid), grid);
  assert.throws(() => parseTerrainGrid({ ...grid, heights: [0] }), /elevation/);
});
