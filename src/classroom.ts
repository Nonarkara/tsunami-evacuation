import type { Person, Rehearsal } from './crowd';

/** v1 is the level-ground group. v2 adds slope pace and slower walkers. Both stay readable:
 * a v1 link, code or drill record keeps the exact schedule it was shared with. */
export const classroomId = 'bang-niang-classroom-v2';
export const classroomIdV1 = 'bang-niang-classroom-v1';
export const classroomQuery = 'bang-niang-v2';
export const classroomQueryV1 = 'bang-niang-v1';
export const classroom = { count: 1500, walk: 1.4, run: 3, slow: 0.8, runShare: 0.25, slowShare: 0.1, width: 2, delay: 0, hills: true };

export function journeyTimes(person: Person) {
  const release = person.legs[0].arrival;
  const movement = person.legs.reduce((total, leg) => total + leg.exit - leg.enter, 0);
  const waiting = person.legs.reduce((total, leg) => total + leg.enter - leg.arrival, 0);
  return { release, movement, waiting, finish: person.finish };
}

export function classroomTimeline(model: Rehearsal) {
  const arrivals = model.people.map(person => person.finish).sort((a, b) => a - b);
  const junction = model.people.flatMap(person => {
    const leg = person.legs.find(item => item.edge === model.bottleneck);
    return leg ? [leg] : [];
  });
  const changes = new Map<number, number>();
  for (const leg of junction) {
    if (leg.enter <= leg.arrival) continue;
    changes.set(leg.arrival, (changes.get(leg.arrival) ?? 0) + 1);
    changes.set(leg.enter, (changes.get(leg.enter) ?? 0) - 1);
  }
  const times = [...changes.keys()].sort((a, b) => a - b);
  let count = 0;
  let peak = { seconds: 0, count: 0 };
  for (const seconds of times) {
    count += changes.get(seconds)!;
    if (count > peak.count) peak = { seconds, count };
  }
  return {
    departure: Math.min(...model.people.map(person => person.legs[0].enter)),
    firstQueue: times[0],
    peak,
    arrivals,
    incoming: junction.map(leg => leg.arrival).sort((a, b) => a - b),
    admitted: junction.map(leg => leg.enter).sort((a, b) => a - b),
  };
}

export type ClassroomRun = Pick<typeof classroom, 'count' | 'walk' | 'runShare' | 'slowShare' | 'width' | 'delay' | 'hills'> & { route: number };
export const defaultClassroomRun: ClassroomRun = { count: classroom.count, walk: classroom.walk,
  runShare: classroom.runShare, slowShare: classroom.slowShare, width: classroom.width, delay: classroom.delay, hills: classroom.hills, route: 1 };
export const classroomRunV1: ClassroomRun = { ...defaultClassroomRun, slowShare: 0, hills: false };
const isV1 = (run: ClassroomRun) => !run.slowShare && !run.hills;

export function parseClassroomRun(value: string): ClassroomRun | undefined {
  if (value.length > 40) return;
  const fields = value.split(',');
  if ((fields.length !== 6 && fields.length !== 8) || !fields.every(field => /^\d+(?:\.\d+)?$/.test(field))) return;
  const [count, walk, runShare, width, delay, route, slowShare = 0, hills = 0] = fields.map(Number);
  if (![500, 1500, 5000].includes(count) || ![0.8, 1.4, 2.4].includes(walk)
      || ![0, 0.1, 0.25, 0.5].includes(runShare) || ![1, 2, 6].includes(width)
      || ![0, 60, 300].includes(delay) || ![0, 1, 2].includes(route)
      || ![0, 0.1, 0.25].includes(slowShare) || ![0, 1].includes(hills) || (slowShare > 0 && walk <= classroom.slow)) return;
  return { count, walk, runShare, slowShare, width, delay, hills: hills === 1, route };
}

export function classroomRunCode(run: ClassroomRun) {
  const code = [run.count, run.walk, run.runShare, run.width, run.delay, run.route];
  return (isV1(run) ? code : [...code, run.slowShare, run.hills ? 1 : 0]).join(',');
}
export function isPresetRun(run: ClassroomRun) {
  return classroomRunCode(run) === classroomRunCode(isV1(run) ? classroomRunV1 : defaultClassroomRun);
}
export function classroomScenario(run: ClassroomRun) { return isV1(run) ? classroomIdV1 : classroomId; }

export function classroomLink(language: 'en' | 'th', page: 'explore' | 'drill', run = defaultClassroomRun) {
  const params = new URLSearchParams({ lang: language, lesson: isV1(run) ? classroomQueryV1 : classroomQuery });
  if (!isPresetRun(run)) params.set('run', classroomRunCode(run));
  return `?${params}#${page}`;
}

export function classroomFromSearch(search: string) {
  const params = new URLSearchParams(search);
  const lesson = params.get('lesson');
  const code = params.get('run');
  const guided = lesson === classroomQuery || lesson === classroomQueryV1;
  const run = guided && code !== null ? parseClassroomRun(code) : undefined;
  const invalid = guided ? code !== null && !run : !!lesson?.startsWith('bang-niang-') || code !== null;
  /** What the link opens: its own settings, or the preset of the version it names. */
  const settings = run ?? (lesson === classroomQueryV1 ? classroomRunV1 : defaultClassroomRun);
  return { guided, run, invalid, settings };
}

export function eventsThrough(times: number[], seconds: number) {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (times[mid] <= seconds) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
