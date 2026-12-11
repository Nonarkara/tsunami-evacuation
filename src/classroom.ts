import type { Person, Rehearsal } from './crowd';

export const classroomId = 'bang-niang-classroom-v1';
export const classroomQuery = 'bang-niang-v1';
export const classroom = { count: 1500, walk: 1.4, run: 3, runShare: 0.25, width: 2, delay: 0 };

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

export type ClassroomRun = Pick<typeof classroom, 'count' | 'walk' | 'runShare' | 'width' | 'delay'> & { route: number };
export const defaultClassroomRun: ClassroomRun = { count: classroom.count, walk: classroom.walk,
  runShare: classroom.runShare, width: classroom.width, delay: classroom.delay, route: 1 };

export function parseClassroomRun(value: string): ClassroomRun | undefined {
  if (value.length > 40) return;
  const fields = value.split(',');
  if (fields.length !== 6 || !fields.every(field => /^\d+(?:\.\d+)?$/.test(field))) return;
  const [count, walk, runShare, width, delay, route] = fields.map(Number);
  if (![500, 1500, 5000].includes(count) || ![0.8, 1.4, 2.4].includes(walk)
      || ![0, 0.1, 0.25, 0.5].includes(runShare) || ![1, 2, 6].includes(width)
      || ![0, 60, 300].includes(delay) || ![0, 1, 2].includes(route)) return;
  return { count, walk, runShare, width, delay, route };
}

export function classroomRunCode({ count, walk, runShare, width, delay, route }: ClassroomRun) {
  return [count, walk, runShare, width, delay, route].join(',');
}

export function classroomLink(language: 'en' | 'th', page: 'explore' | 'drill', run = defaultClassroomRun) {
  const code = classroomRunCode(run);
  const params = new URLSearchParams({ lang: language, lesson: classroomQuery });
  if (code !== classroomRunCode(defaultClassroomRun)) params.set('run', code);
  return `?${params}#${page}`;
}

export function classroomFromSearch(search: string) {
  const params = new URLSearchParams(search);
  const lesson = params.get('lesson');
  const code = params.get('run');
  const guided = lesson === classroomQuery;
  const run = guided && code !== null ? parseClassroomRun(code) : undefined;
  const invalid = guided ? code !== null && !run : !!lesson?.startsWith('bang-niang-') || code !== null;
  return { guided, run, invalid };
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
