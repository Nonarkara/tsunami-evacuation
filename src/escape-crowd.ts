import { DRY, between, cellAt, depthDm, type Wave } from './wave-data';

/** Streets as trees towards the DDPM sites, and mapped buildings to start from. Baked by scripts/khao-lak-2004/bake_crowd.py. */
export type Streets = { nodes: [lng: number, lat: number, next: number, site: number][]; width: number[]; starts: [node: number, footprintM2: number, gapM: number][] };
/** Every number here is an assumption of the exercise, not a count or a survey. */
export const crowdRule = { people: 5000, /** people set off over this many seconds */ spread: 600, /** people per m² */ jam: 4, /** people per metre of width per second */ flow: 1.2, step: 5, snap: 10 };
export type Escape = { times: number[]; cost: Float32Array; people: number;
  /** Per snapshot and person: the street node last passed, and metres left to walk. */
  node: Int16Array; left: Float32Array; state: Uint8Array;
  /** `atSite`: how many of those met by water were already standing at a site. */
  counts: { atSite: number; arrived: number; walking: number; met: number; inside: number; slowed: number }[] };
export const INSIDE = 0, WALKING = 1, ARRIVED = 2, MET = 3;

/** Walking pace in a crowd (Weidmann 1993), as a share of the free pace. */
export const crowdPace = (perM2: number) => perM2 <= .3 ? 1 : Math.max(.05, 1 - Math.exp(-1.913 * (1 / perM2 - 1 / 5.4)));
/** Shares `people` between buildings by footprint; the total is always exact. */
export function shareOut(people: number, footprints: number[]) {
  const all = footprints.reduce((a, b) => a + b, 0), exact = footprints.map(f => people * f / all), out = exact.map(Math.floor);
  const rest = people - out.reduce((a, b) => a + b, 0);
  exact.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, rest).forEach(([, i]) => out[i]++);
  return out;
}
const metres = (a: readonly number[], b: readonly number[]) => Math.hypot((a[0] - b[0]) * 109990, (a[1] - b[1]) * 111195);

/** Walks a crowd down the street trees while the modelled water moves. A street holds only so many people and
 * lets only so many through each second, so a full street holds back the one behind it. Nobody turns around,
 * and a person stops being counted as walking in 10 cm of water. Arriving is not the same as being safe: when the ground at a site
 * floods, the people waiting there are reached too, though the street they arrived by may still be dry. */
export function escape(streets: Streets, wave: Wave, setOff: number, pace: number, people = crowdRule.people, sites: [lng: number, lat: number][] = []): Escape {
  const { jam, flow, step, snap, spread } = crowdRule, { nodes, width, starts } = streets, n = nodes.length;
  const cost = new Float32Array(n), long = new Float32Array(n);
  for (let i = 0; i < n; i++) if (nodes[i][2] >= 0) { long[i] = metres(nodes[i], nodes[nodes[i][2]]); cost[i] = cost[nodes[i][2]] + long[i]; }
  const room = Float32Array.from(width, (w, i) => Math.max(1, jam * w * long[i])), credit = new Float32Array(n);
  const cells = nodes.map(([lng, lat]) => cellAt(wave, lng, lat)), siteCells = sites.map(at => cellAt(wave, ...at)); let atSite = 0;
  // Leaving times are spread evenly, in an order that mixes the buildings and never changes between runs.
  const home: number[] = [], ready: number[] = [];
  shareOut(people, starts.map(s => s[1])).forEach((count, b) => { for (let k = 0; k < count; k++) { const p = home.length; home.push(starts[b][0]); ready.push(setOff + (p * .61803398875 % 1) * spread + starts[b][2] / pace); } });
  const at = Int16Array.from(home), gone = new Float32Array(people), state = new Uint8Array(people), slow = new Uint8Array(people);
  const queue: number[][] = Array.from({ length: n }, () => []); let waiting = home.map((_, p) => p).sort((a, b) => ready[a] - ready[b]);
  const start = wave.times[0], end = wave.times[wave.times.length - 1], shots = Math.floor((end - start) / snap) + 1, times: number[] = [], counts: Escape['counts'] = [];
  const node = new Int16Array(shots * people), left = new Float32Array(shots * people), states = new Uint8Array(shots * people), size = wave.rows * wave.cols;
  for (let s = 0; times.length < shots; s++) {
    const now = start + s * step, { a, b, t } = between(wave, now), frame = (t < .5 ? a : b) * size;
    const under = (c: number | null) => { if (c === null) return false; const h = wave.surface[frame + c]; return h !== DRY && depthDm(h, wave.ground[c]) >= 1; }, wet = (i: number) => under(cells[i]);
    // Water does not wait for people to leave the building.
    if (now >= setOff) for (const p of waiting) if (wet(home[p])) state[p] = MET;
    for (let i = 0; i < n; i++) credit[i] = Math.min(credit[i] + flow * width[i] * step, Math.max(1, flow * width[i] * step * 2));
    // Index order runs from the sites outwards, so room opens ahead before those behind move into it.
    for (let i = 0; i < n; i++) {
      const line = queue[i]; if (!line.length) continue;
      const stop = nodes[i][2] < 0, v = pace * crowdPace(line.length / Math.max(1, width[i] * long[i])), stay: number[] = [];
      for (const p of line) {
        if (stop) { state[p] = ARRIVED; continue; }
        gone[p] += v * step; slow[p] = v < pace * .7 ? 1 : 0;
        let here = i;
        while (gone[p] >= long[here]) {
          const on = nodes[here][2], target = nodes[on][2] < 0;
          if (target) { at[p] = on; gone[p] = 0; state[p] = ARRIVED; here = on; break; }
          if (queue[on].length >= room[on] || credit[on] < 1) break;
          credit[on]--; gone[p] -= long[here]; here = on;
        }
        if (state[p] === ARRIVED) continue;
        if (here !== i) { at[p] = here; queue[here].push(p); }
        else {
          // Those held at the end of a street stand behind each other, at the spacing of a full street.
          const last = long[i] - stay.length / (jam * width[i]);
          if (gone[p] > last) { gone[p] = Math.max(0, last); slow[p] = 1; }
          stay.push(p);
        }
      }
      queue[i] = stay;
    }
    // A person steps out only when their street has room.
    waiting = waiting.filter(p => {
      const i = home[p];
      if (state[p] !== INSIDE) return false;
      if (ready[p] > now || queue[i].length >= room[i]) return true;
      if (nodes[i][2] < 0) state[p] = ARRIVED; else { state[p] = WALKING; queue[i].push(p); }
      return false;
    });
    for (let i = 0; i < n; i++) if (queue[i].length && (wet(i) || nodes[i][2] >= 0 && wet(nodes[i][2]))) {
      const nearEnd = nodes[i][2] >= 0 && wet(nodes[i][2]), nearStart = wet(i);
      queue[i] = queue[i].filter(p => { const caught = gone[p] * 2 < long[i] ? nearStart : nearEnd; if (caught) state[p] = MET; return !caught; });
    }
    siteCells.forEach((c, site) => { if (under(c)) for (let p = 0; p < people; p++) if (state[p] === ARRIVED && nodes[at[p]][3] === site) { state[p] = MET; atSite++; } });
    if (s * step % snap === 0) {
      const o = times.length * people, c = { atSite, arrived: 0, walking: 0, met: 0, inside: 0, slowed: 0 };
      for (let p = 0; p < people; p++) {
        node[o + p] = at[p]; left[o + p] = cost[at[p]] - gone[p]; states[o + p] = state[p];
        if (state[p] === ARRIVED) c.arrived++; else if (state[p] === MET) c.met++; else if (state[p] === INSIDE) c.inside++; else { c.walking++; if (slow[p]) c.slowed++; }
      }
      times.push(now); counts.push(c);
    }
  }
  return { times, cost, people, node, left, state: states, counts };
}
/** Writes [lng, lat, state] for each person at one moment. Between snapshots people move along the street, never across it. */
export function crowdAt(e: Escape, streets: Streets, seconds: number, out: Float64Array, stride?: Float32Array) {
  const f = Math.max(0, Math.min(e.times.length - 1, (seconds - e.times[0]) / crowdRule.snap)), a = Math.floor(f), b = Math.min(a + 1, e.times.length - 1), t = f - a;
  const speed=(i:number,j:number)=>Math.max(0,(e.left[i]-e.left[j])/crowdRule.snap);
  const blend=Math.min(1,Math.min(t,1-t)*crowdRule.snap*2);
  for (let p = 0; p < e.people; p++) {
    const from = a * e.people + p, to = b * e.people + p, left = e.left[from] + (e.left[to] - e.left[from]) * t;
    let i = e.node[from];
    while (streets.nodes[i][2] >= 0 && e.cost[streets.nodes[i][2]] >= left) i = streets.nodes[i][2];
    const here = streets.nodes[i], on = here[2] < 0 ? here : streets.nodes[here[2]], span = e.cost[i] - (here[2] < 0 ? e.cost[i] : e.cost[here[2]]), k = span > 0 ? Math.max(0, Math.min(1, (e.cost[i] - left) / span)) : 0;
    // Street figures turn with their edge and plant their feet when progress stops.
    if (stride && e.state[from] === WALKING) {
      stride[p*2] = Math.atan2((on[0]-here[0])*109990, (here[1]-on[1])*111195);
      stride[p*2+1] = e.left[p] - left;
      // The last third supplies actual progress, so blocked runners settle
      // onto both feet. Positions and snapshot counts stay unchanged.
      if (stride.length >= 3*e.people) {
        const v=speed(from,to);
        const before=a>0 ? speed(from-e.people,from) : v;
        const after=b+1<e.times.length ? speed(to,to+e.people) : v;
        stride[2*e.people+p]=v+(1-blend)*.5*((t<.5?before:after)-v);
      }
    }
    out[p * 3] = here[0] + (on[0] - here[0]) * k; out[p * 3 + 1] = here[1] + (on[1] - here[1]) * k; out[p * 3 + 2] = e.state[from];
  }
  return out;
}
