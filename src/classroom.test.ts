import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { classroom, classroomTimeline, journeyTimes } from './classroom';
import { admissionRate, distance, frame, simulate, type RouteData } from './crowd';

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
