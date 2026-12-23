/** Reader for the 2004 reconstruction baked by scripts/khao-lak-2004. Format: see bake_wave.py. */
export type Wave = {
  rows: number; cols: number; west: number; south: number; step: number;
  /** Seconds after the earthquake, one per frame. */
  times: Int32Array;
  /** Metres above mean sea level, row 0 = south. */
  ground: Float32Array;
  /** Decimetres above mean sea level per frame and cell; DRY where the cell holds no water. */
  surface: Int8Array;
};
export const DRY = -128;
/** 26 December 2004, 07:58:53 in Thailand (UTC+7). */
export const QUAKE_LOCAL = 7 * 3600 + 58 * 60 + 53;
/** Sea-level reading point off Bang Niang. Its bed is 7.5 m down, so it never runs dry and always reads water. */
export const BANG_NIANG = [98.224, 8.67] as const;

export function decodeWave(buffer: ArrayBuffer): Wave {
  const v = new DataView(buffer);
  if (buffer.byteLength < 36) throw new Error('Wave file is incomplete.');
  const [rows, cols, frames] = [0, 4, 8].map(o => v.getInt32(o, true));
  const [west, south, step] = [12, 20, 28].map(o => v.getFloat64(o, true));
  const cells = rows * cols, body = 36 + frames * 4 + cells * 2;
  if (rows < 2 || cols < 2 || frames < 2 || buffer.byteLength !== body + frames * cells) throw new Error('Wave file is incomplete.');
  const times = Int32Array.from({ length: frames }, (_, i) => v.getInt32(36 + i * 4, true));
  const ground = Float32Array.from({ length: cells }, (_, i) => v.getInt16(36 + frames * 4 + i * 2, true) / 10);
  const surface = new Int8Array(buffer.slice(body));
  for (let i = cells; i < surface.length; i++) surface[i] += surface[i - cells];
  return { rows, cols, west, south, step, times, ground, surface };
}
export async function loadWave(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) throw new Error('Wave file is unavailable.');
  return decodeWave(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
/** The two frames around a time and how far between them it falls. */
export function between(w: Wave, seconds: number) {
  const last = w.times.length - 1;
  let lo = 0, hi = last;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (w.times[mid] <= seconds) lo = mid; else hi = mid; }
  return { a: lo, b: hi, t: Math.max(0, Math.min(1, (seconds - w.times[lo]) / (w.times[hi] - w.times[lo]))) };
}
export function cellAt(w: Wave, lng: number, lat: number) {
  const i = Math.floor((lng - w.west) / w.step), j = Math.floor((lat - w.south) / w.step);
  return i < 0 || j < 0 || i >= w.cols || j >= w.rows ? null : j * w.cols + i;
}
/** Water level at one cell for every frame, metres; a dry cell reads as its own ground. */
export function levelsAt(w: Wave, cell: number) {
  return Array.from(w.times, (_, f) => { const s = w.surface[f * w.rows * w.cols + cell]; return s === DRY ? w.ground[cell] : s / 10; });
}
/** Whole decimetres of water above ground. Both are stored as whole decimetres; subtracting the metres loses exact 0.1 m depths. */
const depthDm = (surface: number, groundM: number) => surface - Math.round(groundM * 10);
/** Land under at least 10 cm of water, square kilometres, for every frame. */
export function floodedKm2(w: Wave) {
  const n = w.rows * w.cols, dy = w.step * 111.195;
  return Array.from(w.times, (_, f) => {
    let area = 0;
    for (let c = 0; c < n; c++) {
      const s = w.surface[f * n + c];
      if (s !== DRY && w.ground[c] > .15 && depthDm(s, w.ground[c]) >= 1) area += dy * dy * Math.cos((w.south + Math.floor(c / w.cols) * w.step) * Math.PI / 180);
    }
    return area;
  });
}
export const localTime = (seconds: number) => {
  const s = Math.round((QUAKE_LOCAL + seconds) / 60) * 60;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}`;
};

export type PlanSite = { id: string; th: string; en: string; kind: 'site' | 'building'; at: [number, number]; groundM: number; waterM: [number, number]; within60M: [number, number] };
export type Plan = { sites: PlanSite[]; arrows: [number, number][][]; routes: { site: string; lengthM: number; path: [number, number][] }[]; zone: [number, number][][] };
/** A walker's place on a path after walking `metres`, held at the end. */
export function along(path: [number, number][], metres: number): [number, number] {
  let left = Math.max(0, metres);
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], d = Math.hypot((b[0] - a[0]) * 109990, (b[1] - a[1]) * 111195);
    if (left <= d && d > 0) return [a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d];
    left -= d;
  }
  return path[path.length - 1];
}
/** Water above ground at a place and moment, metres, from the nearest frame. */
export function depthAt(w: Wave, at: [number, number], seconds: number) {
  const cell = cellAt(w, ...at), { a, b, t } = between(w, seconds);
  if (cell === null) return 0;
  const s = w.surface[(t < .5 ? a : b) * w.rows * w.cols + cell];
  return s === DRY ? 0 : Math.max(0, depthDm(s, w.ground[cell]) / 10);
}
/** When a walker first stands in 10 cm of modelled water before the end of the path; undefined if never. Not a safety result. */
export function meetsWater(w: Wave, path: [number, number][], lengthM: number, start: number, pace: number) {
  for (let s = 0; s * pace < lengthM; s += 5) if (depthAt(w, along(path, s * pace), start + s) >= .1) return start + s;
}
