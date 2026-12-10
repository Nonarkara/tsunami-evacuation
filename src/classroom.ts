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
    junction,
  };
}
