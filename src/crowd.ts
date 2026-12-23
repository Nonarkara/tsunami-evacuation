/** Deterministic point-queue exercise: FIFO admission at each node, free-flow links
 * (a faster person may pass a slower one on the same link). Not calibrated evacuation ABMS. */
export type Coord = [number, number];
export type ExerciseRoute = { name: string; nodeIds: string[]; coordinates: Coord[]; osmWays: string[] };
export type RouteData = { source: string; accessed: string; destination: Coord; routes: ExerciseRoute[] };
export type Leg = { from: Coord; to: Coord; arrival: number; enter: number; exit: number; edge: string };
export type Person = { id: number; route: number; legs: Leg[]; finish: number; speed: number; run: boolean; slow: boolean };
export type Rehearsal = { people: Person[]; duration: number; bottleneck: string; distance: number[]; maxQueueWait: number; runCount: number; walkSpeed: number; runSpeed: number; slowCount: number; slowSpeed: number; terrain?: TerrainGrid; paceFactors: Map<string, number> };
/** A share of the group moving at a run pace. An assumed exercise parameter, not advice. */
export type RunnerPlan = { count: number; speed: number };
/** Slower walkers and terrain. Both are optional so older shared runs keep their exact schedule. */
export type GroupPlan = { slow?: RunnerPlan; terrain?: TerrainGrid };
export const RELEASE_INTERVAL = 0.15;
export const DEFAULT_LINK_WIDTH = 6;
export function admissionRate(width: number) { return 1.2 * width; }
export function distance(a: Coord, b: Coord) {
  const rad = Math.PI / 180, dy = (b[1] - a[1]) * rad, dx = (b[0] - a[0]) * rad;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.sin(dy / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dx / 2) ** 2));
}
/** Share of the level-ground pace kept on a grade: Tobler's hiking function (1993), normalised
 * to 1 on the level and capped there, so a gentle descent never beats the chosen pace. */
export function slopePace(grade: number) {
  return Math.min(1, Math.exp(-3.5 * Math.abs(grade + 0.05)) / Math.exp(-0.175));
}
/** The DEM snapshot samples about every 100 m, so a grade needs a longer run than one short link. */
export const GRADE_WINDOW_M = 200;
/** Pace share per link, keyed by its start node. A window runs downstream from the link; near the
 * end it may slide back, but never past a node where approaches join or start, so routes that share
 * a link agree on its grade. Outside the grid the pace is unchanged. */
export function paceFactors(data: RouteData, grid: TerrainGrid) {
  const factors = new Map<string, number>();
  const before = new Map<string, Set<string>>();
  for (const { nodeIds } of data.routes) nodeIds.forEach((id, i) => before.set(id, (before.get(id) ?? new Set()).add(nodeIds[i - 1] ?? 'start')));
  for (const route of data.routes) {
    const at = [0];
    route.coordinates.slice(1).forEach((p, i) => at.push(at[i] + distance(route.coordinates[i], p)));
    const total = at[at.length - 1];
    const height = (metres: number) => {
      const i = Math.max(1, at.findIndex(value => value >= metres));
      const [a, b] = [route.coordinates[i - 1], route.coordinates[i]];
      const t = (metres - at[i - 1]) / (at[i] - at[i - 1]);
      return smoothElevation(grid, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    };
    let joined = 0;
    for (let i = 0; i < at.length - 1; i++) {
      if (before.get(route.nodeIds[i])!.size > 1) joined = at[i];
      if (factors.has(route.nodeIds[i])) continue;
      const start = Math.max(joined, Math.min(at[i], total - GRADE_WINDOW_M));
      const end = Math.min(total, Math.max(start + GRADE_WINDOW_M, at[i + 1]));
      const low = height(start), high = height(end);
      factors.set(route.nodeIds[i], low === null || high === null ? 1 : slopePace((high - low) / (end - start)));
    }
  }
  return factors;
}
/** Split `total` between origins in proportion to their size; the parts always sum to `total`. */
function apportion(sizes: number[], total: number) {
  const count = sizes.reduce((sum, size) => sum + size, 0);
  const quotas = sizes.map(size => Math.floor(size * total / count));
  const remainder = total - quotas.reduce((sum, quota) => sum + quota, 0);
  sizes.map((size, i) => ({ i, fraction: size * total / count - quotas[i] }))
    .sort((a, b) => b.fraction - a.fraction).slice(0, remainder).forEach(({ i }) => quotas[i]++);
  return quotas;
}
export function simulate(data: RouteData, count: number, speed: number, width: number, preparationSeconds = 0, runners?: RunnerPlan, changePaceFor?: number, { slow, terrain }: GroupPlan = {}): Rehearsal {
  if (!Number.isInteger(count) || count < 1 || count > 10000 || !Number.isFinite(speed) || !Number.isFinite(width) || speed <= 0 || width <= 0) throw new Error('Invalid exercise inputs');
  if (!Number.isFinite(preparationSeconds) || preparationSeconds < 0 || preparationSeconds > 3600) throw new Error('Invalid preparation delay');
  const runCount = Math.min(count, Math.max(0, Math.round(runners?.count ?? 0)));
  const runSpeed = runCount || changePaceFor !== undefined ? (runners?.speed ?? 0) : 0;
  if ((runCount || changePaceFor !== undefined) && (!Number.isFinite(runSpeed) || runSpeed <= speed)) throw new Error('Run pace must be faster than the walking pace');
  // Runners are chosen first; the slower share is drawn from the people who walk.
  const slowCount = Math.min(count - runCount, Math.max(0, Math.round(slow?.count ?? 0)));
  const slowSpeed = slowCount ? slow!.speed : 0;
  if (slowCount && (!(slowSpeed > 0) || slowSpeed >= speed)) throw new Error('Slower pace must be below the walking pace');
  const factors = terrain ? paceFactors(data, terrain) : new Map<string, number>();
  // The route snapshot is a shortest-path tree: each shared node has one downstream link.
  const nodes = new Map<string, { from: Coord; to: Coord; next: string; metres: number; remaining: number; arrivals: { id: number; time: number }[] }>();
  const lengths = data.routes.map(r => r.coordinates.slice(1).reduce((v, p, i) => v + distance(r.coordinates[i], p), 0));
  data.routes.forEach(r => {
    let remaining = 0;
    for (let j = r.nodeIds.length - 2; j >= 0; j--) {
      const metres = distance(r.coordinates[j], r.coordinates[j + 1]);
      remaining += metres;
      const id = r.nodeIds[j], next = r.nodeIds[j + 1];
      if (nodes.has(id) && nodes.get(id)!.next !== next) throw new Error('Routes must share a downstream tree');
      if (!nodes.has(id)) nodes.set(id, { from: r.coordinates[j], to: r.coordinates[j + 1], next, metres, remaining, arrivals: [] });
    }
  });
  // A shared link near the endpoint is an experimental pinch point, not a surveyed obstruction.
  const shared = [...nodes].filter(([id]) => data.routes.every(r => r.nodeIds.includes(id))).sort((a, b) => b[1].remaining - a[1].remaining);
  const bottleneck = shared[Math.min(2, shared.length - 1)]?.[0] ?? data.routes[0].nodeIds[0];
  const people: Person[] = Array.from({ length: count }, (_, id) => ({ id, route: id % data.routes.length, legs: [], finish: 0, speed, run: false, slow: false }));
  // Apportion runners by origin before spreading them across release slots.
  const routeCount = data.routes.length;
  const sizes = data.routes.map((_, i) => Math.floor((count + routeCount - 1 - i) / routeCount));
  const quotas = apportion(sizes, runCount);
  const slowQuotas = apportion(sizes.map((size, i) => size - quotas[i]), slowCount);
  const walkersSeen = sizes.map(() => 0);
  people.forEach(p => {
    const slot = Math.floor(p.id / routeCount);
    const fraction = quotas[p.route] / sizes[p.route];
    const phase = p.route / routeCount;
    const assignedRun = Math.floor((slot + 1) * fraction + phase) > Math.floor(slot * fraction + phase);
    p.run = p.id === changePaceFor ? !assignedRun : assignedRun;
    if (!assignedRun) {
      const walker = walkersSeen[p.route]++, share = slowQuotas[p.route] / (sizes[p.route] - quotas[p.route]);
      p.slow = !p.run && Math.floor((walker + 1) * share + 1e-9) > Math.floor(walker * share + 1e-9);
    }
    if (p.run) p.speed = runSpeed;
    else if (p.slow) p.speed = slowSpeed;
    nodes.get(data.routes[p.route].nodeIds[0])!.arrivals.push({ id: p.id, time: preparationSeconds + slot * RELEASE_INTERVAL });
  });
  let maxQueueWait = 0;
  [...nodes].sort((a, b) => b[1].remaining - a[1].remaining).forEach(([id, n]) => {
    n.arrivals.sort((a, b) => a.time - b.time || a.id - b.id);
    let nextEntry = 0;
    const headway = 1 / admissionRate(id === bottleneck ? width : DEFAULT_LINK_WIDTH);
    const factor = factors.get(id) ?? 1;
    n.arrivals.forEach(a => {
      const person = people[a.id];
      const enter = Math.max(a.time, nextEntry), exit = enter + n.metres / (person.speed * factor);
      nextEntry = enter + headway;
      maxQueueWait = Math.max(maxQueueWait, enter - a.time);
      person.legs.push({ from: n.from, to: n.to, arrival: a.time, enter, exit, edge: id });
      person.finish = exit;
      nodes.get(n.next)?.arrivals.push({ id: a.id, time: exit });
    });
  });
  return { people, duration: Math.ceil(Math.max(...people.map(p => p.finish))), bottleneck, distance: lengths, maxQueueWait, runCount: people.filter(p => p.run).length, walkSpeed: speed, runSpeed, slowCount, slowSpeed, terrain, paceFactors: factors };
}
export function frame(model: Rehearsal, seconds: number) {
  let arrived = 0, queued = 0, walking = 0, pending = 0, running = 0;
  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  const groups = new Map<string, GeoJSON.Feature<GeoJSON.Point>>();
  model.people.forEach(p => {
    if (seconds >= p.finish) { arrived++; return; }
    let lo = 0, hi = p.legs.length - 1;
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (p.legs[mid].exit <= seconds) lo = mid + 1; else hi = mid; }
    const leg = p.legs[lo];
    if (seconds < leg.arrival) pending++;
    else if (seconds < leg.enter) queued++;
    else walking++;
    const moving = seconds >= leg.enter;
    if (moving && p.run) running++;
    const t = moving ? Math.min(1, (seconds - leg.enter) / (leg.exit - leg.enter)) : 0;
    // Point queues have no modeled physical footprint. Aggregate at the exact node.
    const status = seconds < leg.arrival ? 'pending' : seconds < leg.enter ? 'queued' : 'walking';
    const coordinates: Coord = [leg.from[0] + (leg.to[0] - leg.from[0]) * t, leg.from[1] + (leg.to[1] - leg.from[1]) * t];
    if (moving) {
      features.push({ type: 'Feature', properties: { status, count: 1, person: p.id, route: p.route, edge: leg.edge, run: p.run, slow: p.slow }, geometry: { type: 'Point', coordinates } });
    } else {
      const key = `${status}:${leg.edge}`;
      const existing = groups.get(key);
      if (existing) existing.properties!.count++;
      else groups.set(key, { type: 'Feature', properties: { status, count: 1, edge: leg.edge }, geometry: { type: 'Point', coordinates: [...leg.from] } });
    }
  });
  features.push(...groups.values());
  return { arrived, queued, walking, pending, running, type: 'FeatureCollection' as const, features };
}
/** When a share of the group has arrived; 1 gives the last arrival. */
export function arrivalBy(people: Person[], share: number) {
  return people.map(p => p.finish).sort((a, b) => a - b)[Math.ceil(people.length * share) - 1];
}
export type CrowdSample = { seconds: number; pending: number; walking: number; queued: number; arrived: number };
/** The four crowd states over the whole run, with the same boundaries as `frame`. */
export function crowdHistory(model: Rehearsal, steps = 160): CrowdSample[] {
  const step = model.duration / steps;
  const change = Array.from({ length: steps + 2 }, () => ({ released: 0, queued: 0, arrived: 0 }));
  const at = (seconds: number) => Math.min(steps + 1, Math.max(0, Math.ceil(seconds / step)));
  for (const person of model.people) {
    change[at(person.legs[0].arrival)].released++;
    change[at(person.finish)].arrived++;
    for (const leg of person.legs) if (leg.enter > leg.arrival) {
      change[at(leg.arrival)].queued++;
      change[at(leg.enter)].queued--;
    }
  }
  let released = 0, queued = 0, arrived = 0;
  return change.slice(0, steps + 1).map((delta, i) => {
    released += delta.released; queued += delta.queued; arrived += delta.arrived;
    return { seconds: i * step, pending: model.people.length - released, queued, arrived, walking: released - queued - arrived };
  });
}
/** People on one path in equal bins from its start to its end, including those who joined from
 * other approaches. Waiting people count at their node; people not yet released are left out. */
export function crowdAlong(features: GeoJSON.Feature<GeoJSON.Point>[], route: ExerciseRoute, chainage: number[], bins: number) {
  const links = new Map(route.nodeIds.map((id, i) => [id, i])), total = chainage[chainage.length - 1];
  const counts = Array.from({ length: bins }, () => 0);
  for (const { properties, geometry } of features) {
    const i = links.get(properties?.edge);
    if (i === undefined || properties?.status === 'pending') continue;
    const metres = chainage[i] + distance(route.coordinates[i], geometry.coordinates as Coord);
    counts[Math.min(bins - 1, Math.floor(bins * metres / total))] += properties?.count ?? 0;
  }
  return counts;
}
/** Most people `crowdAlong` can report in one bin at any moment. Each stay is widened to whole time
 * steps, so this can sit slightly above the true peak and never below it. */
export function crowdAlongPeak(model: Rehearsal, route: ExerciseRoute, chainage: number[], bins: number, steps = 600) {
  const links = new Map(route.nodeIds.map((id, i) => [id, i])), size = chainage[chainage.length - 1] / bins, row = steps + 2;
  const change = new Int32Array(bins * row);
  const slot = (seconds: number) => Math.min(steps, Math.floor(seconds / model.duration * steps));
  for (const person of model.people) {
    let bin = -1, since = 0;
    const move = (next: number, seconds: number) => {
      if (next === bin) return;
      if (bin >= 0) { change[bin * row + slot(since)]++; change[bin * row + slot(seconds) + 1]--; }
      bin = next; since = seconds;
    };
    for (const leg of person.legs) {
      const i = links.get(leg.edge);
      if (i === undefined) continue;
      const from = chainage[i], length = chainage[i + 1] - from, last = Math.min(bins - 1, Math.floor((from + length) / size));
      const first = Math.min(bins - 1, Math.floor(from / size));
      move(first, leg.arrival);
      for (let b = first + 1; b <= last; b++) move(b, leg.enter + (leg.exit - leg.enter) * (b * size - from) / length);
    }
    move(-1, person.finish);
  }
  let peak = 0;
  for (let b = 0; b < bins; b++) for (let s = 0, now = 0; s <= steps; s++) peak = Math.max(peak, now += change[b * row + s]);
  return peak;
}
export type TerrainGrid = { w: number; h: number; west: number; east: number; north: number; south: number; heights: number[]; source: string; accessed: string };
export function elevation(grid: TerrainGrid, p: Coord) {
  if (p[0] < grid.west || p[0] > grid.east || p[1] < grid.south || p[1] > grid.north) return null;
  const x = Math.round((p[0] - grid.west) / (grid.east - grid.west) * (grid.w - 1));
  const y = Math.round((grid.north - p[1]) / (grid.north - grid.south) * (grid.h - 1));
  return grid.heights[y * grid.w + x];
}
/** Bilinear height between the four nearest samples; null outside the grid. */
export function smoothElevation(grid: TerrainGrid, p: Coord) {
  if (p[0] < grid.west || p[0] > grid.east || p[1] < grid.south || p[1] > grid.north) return null;
  const x = (p[0] - grid.west) / (grid.east - grid.west) * (grid.w - 1), y = (grid.north - p[1]) / (grid.north - grid.south) * (grid.h - 1);
  const i = Math.min(grid.w - 2, Math.floor(x)), j = Math.min(grid.h - 2, Math.floor(y)), a = x - i, b = y - j;
  const h = (dx: number, dy: number) => grid.heights[(j + dy) * grid.w + i + dx];
  return (1 - b) * ((1 - a) * h(0, 0) + a * h(1, 0)) + b * ((1 - a) * h(0, 1) + a * h(1, 1));
}
/** Static ocean-connected terrain screening, NEVER a tsunami footprint. */
export function waterScreen(grid: TerrainGrid, level: number): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  const seen = new Uint8Array(grid.w * grid.h), queue: number[] = [];
  for (let y = 0; y < grid.h; y++) { const i = y * grid.w; if (grid.heights[i] <= level) { seen[i] = 1; queue.push(i); } }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % grid.w;
    [x > 0 ? i - 1 : -1, x < grid.w - 1 ? i + 1 : -1, i - grid.w, i + grid.w].forEach(j => {
      if (j >= 0 && j < seen.length && !seen[j] && grid.heights[j] <= level) { seen[j] = 1; queue.push(j); }
    });
  }
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  const dx = (grid.east - grid.west) / (grid.w - 1), dy = (grid.north - grid.south) / (grid.h - 1);
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w;) {
    if (!seen[y * grid.w + x]) { x++; continue; }
    const start = x; while (x < grid.w && seen[y * grid.w + x]) x++;
    const w = grid.west + (start - .5) * dx, e = grid.west + (x - .5) * dx, n = grid.north - (y - .5) * dy, s = n - dy;
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
  }
  return { type: 'FeatureCollection', features };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is Coord {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85;
}

export function parseExerciseRoutes(value: unknown): RouteData {
  if (!isRecord(value) || typeof value.source !== 'string' || typeof value.accessed !== 'string'
      || !isCoordinate(value.destination) || !Array.isArray(value.routes) || !value.routes.length) {
    throw new Error('Invalid route snapshot');
  }
  const nodes = new Map<string, { point: Coord; next?: string }>();
  const destination = value.destination.join(',');
  let destinationNode: string | undefined;
  for (const route of value.routes) {
    if (!isRecord(route) || typeof route.name !== 'string' || !Array.isArray(route.nodeIds)
        || !Array.isArray(route.coordinates) || route.nodeIds.length !== route.coordinates.length
        || route.nodeIds.length < 2 || !route.nodeIds.every(id => typeof id === 'string' && id)
        || new Set(route.nodeIds).size !== route.nodeIds.length || !route.coordinates.every(isCoordinate)
        || !Array.isArray(route.osmWays) || !route.osmWays.every(id => typeof id === 'string')) {
      throw new Error('Invalid route geometry');
    }
    const end = route.nodeIds.at(-1);
    if (route.coordinates.at(-1)!.join(',') !== destination || (destinationNode !== undefined && end !== destinationNode)) {
      throw new Error('Routes must terminate at one mapped node');
    }
    destinationNode = end;
    const { nodeIds } = route;
    route.coordinates.forEach((point, index, points) => {
      const id = nodeIds[index], next = nodeIds[index + 1];
      const existing = nodes.get(id);
      if ((existing && (existing.next !== next || existing.point.join(',') !== point.join(',')))
          || (points[index + 1] && point.join(',') === points[index + 1].join(','))) {
        throw new Error('Invalid shared route node');
      }
      nodes.set(id, { point, next });
    });
  }
  return value as unknown as RouteData;
}

export function parseTerrainGrid(value: unknown): TerrainGrid {
  if (!isRecord(value) || typeof value.w !== 'number' || typeof value.h !== 'number'
      || !Number.isInteger(value.w) || !Number.isInteger(value.h) || value.w < 2 || value.h < 2
      || !isCoordinate([value.west, value.south]) || !isCoordinate([value.east, value.north])
      || Number(value.west) >= Number(value.east) || Number(value.south) >= Number(value.north)
      || typeof value.source !== 'string' || typeof value.accessed !== 'string'
      || !Array.isArray(value.heights) || value.heights.length !== value.w * value.h || !value.heights.every(Number.isFinite)) {
    throw new Error('Invalid elevation grid');
  }
  return value as unknown as TerrainGrid;
}
