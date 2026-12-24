import * as maplibregl from 'maplibre-gl';
import contourLibrary from 'maplibre-contour';
import type { Map as LibreMap } from 'maplibre-gl';

/** Real heights for the maps, and contour lines cut from exactly those heights, so a line always lies on
 * the ground it describes. Khao Lak uses our 30 m tiles; everywhere else uses the public terrain tiles. */
const LOCAL: Record<string, [number, number, number, number]> = { 10: [791, 791, 486, 487], 11: [1582, 1583, 973, 975], 12: [3165, 3166, 1947, 1950], 13: [6330, 6333, 3895, 3900] };
const PUBLIC = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
export type Ground = 'khaolak' | 'world';
/** Zoom of the finest tiles; closer in, the same heights are stretched. */
export const DEEPEST: Record<Ground, number> = { khaolak: 13, world: 15 };
export function heightTile(ground: Ground, z: number, x: number, y: number) {
  const b = ground === 'khaolak' && LOCAL[z];
  return b && x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3] ? `/data/dem/${z}/${x}/${y}.png` : `${PUBLIC}/${z}/${x}/${y}.png`;
}
/** Metres between lines, finest first. The 5 and 10 m lines are drawn from further out near the shore of Khao Lak, where the
 * ground data has trees and roofs taken out; on the hills it would be drawing the canopy. */
export function contourLevels(ground: Ground, zoom: number) {
  return zoom < 12 ? [100, 500] : ground === 'khaolak' ? zoom < 14 ? [5, 20, 100] : [5, 10, 50] : zoom < 13 ? [50, 250] : zoom < 14 ? [20, 100] : [10, 50];
}
let registered = false;
export function registerHeights() {
  if (registered) return; registered = true;
  const path = (url: string) => { const [ground, z, x, y] = url.replace(/^[a-z]+:\/\//, '').split('/'); return { ground: ground as Ground, z: +z, x: +x, y: +y }; };
  maplibregl.addProtocol('heights', async ({ url }, abort) => {
    const { ground, z, x, y } = path(url), r = await fetch(heightTile(ground, z, x, y), { signal: abort.signal });
    if (!r.ok) throw new Error('Height tile unavailable');
    return { data: await r.arrayBuffer() };
  });
  const managers = Object.fromEntries((['khaolak', 'world'] as const).map(ground => [ground, new contourLibrary.LocalDemManager({
    demUrlPattern: `${ground}/{z}/{x}/{y}`, encoding: 'terrarium', maxzoom: DEEPEST[ground], cacheSize: 60, timeoutMs: 15000,
    getTile: async (url, abort) => {
      const { z, x, y } = path(url), r = await fetch(heightTile(ground, z, x, y), { signal: abort.signal });
      if (!r.ok) throw new Error('Height tile unavailable');
      return { data: await r.blob() };
    },
  })])) as Record<Ground, InstanceType<typeof contourLibrary.LocalDemManager>>;
  maplibregl.addProtocol('contour', async ({ url }, abort) => {
    const { ground, z, x, y } = path(url);
    const { arrayBuffer } = await managers[ground].fetchContourTile(z, x, y, { levels: contourLevels(ground, z), contourLayer: 'contours', elevationKey: 'ele', levelKey: 'level', buffer: 1, subsampleBelow: 256 }, abort);
    return { data: arrayBuffer.slice(0) };
  });
}
const shown = (ground: Ground): maplibregl.FilterSpecification => ground === 'khaolak'
  ? ['all', ['>', ['get', 'ele'], 0], ['any', ['>', ['get', 'level'], 0], ['<=', ['get', 'ele'], 10], ['==', ['%', ['get', 'ele'], 100], 0]]] : ['>', ['get', 'ele'], 0];

/** Adds the lines and their heights below `before`. With terrain on they drape over the 3D ground. */
export function addContours(map: LibreMap, ground: Ground, before?: string) {
  map.addSource('contours', { type: 'vector', tiles: [`contour://${ground}/{z}/{x}/{y}`], minzoom: 10, maxzoom: 15 });
  // The release check reads this: a control that draws no line must not pass.
  const count = () => { const n = map.querySourceFeatures('contours', { sourceLayer: 'contours' }).length; if (n) { map.getContainer().dataset.contours = String(n); map.off('idle', count); } };
  map.on('idle', count);
  const top = ['==', ['%', ['get', 'ele'], 50], 0] as maplibregl.ExpressionSpecification;
  map.addLayer({ id: 'contours', type: 'line', source: 'contours', 'source-layer': 'contours', minzoom: 11, filter: shown(ground),
    // With terrain on, lines are drawn into cached ground tiles: a fade would be frozen at its first frame.
    paint: { 'line-color-transition': { duration: 0 }, 'line-opacity-transition': { duration: 0 }, 'line-color': '#f3efe2', 'line-opacity': ['case', top, .85, .5], 'line-width': ['case', top, 1.5, .8] } }, before);
  map.addLayer({ id: 'contour-heights', type: 'symbol', source: 'contours', 'source-layer': 'contours', minzoom: 12, filter: ['all', shown(ground), ['any', ['==', ['%', ['get', 'ele'], 20], 0], ['<=', ['get', 'ele'], 10]]] as maplibregl.FilterSpecification,
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 120, 'text-field': ['concat', ['get', 'ele'], ' m'], 'text-font': ['Jost'], 'text-size': 11, 'text-max-angle': 40, 'text-padding': 6, 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'viewport' },
    paint: { 'text-color': '#181c1c', 'text-halo-color': '#f3efe2', 'text-halo-width': 1.6 } }, before);
}
/** Swaps the photograph for plain shaded ground, where the lines are the drawing. */
export function showContourGround(map: LibreMap, plain: boolean) {
  if (!map.getLayer('contours')) return;
  if (map.getLayer('aerial')) map.setLayoutProperty('aerial', 'visibility', plain ? 'none' : 'visible');
  const top = ['==', ['%', ['get', 'ele'], 50], 0] as maplibregl.ExpressionSpecification;
  map.setPaintProperty('contours', 'line-color', plain ? '#5b4a35' : '#f3efe2');
  map.setPaintProperty('contours', 'line-opacity', plain ? ['case', top, .95, .6] : ['case', top, .85, .5]);
}
/** One map button: photograph, or contour map. */
export class ContourControl implements maplibregl.IControl {
  private box?: HTMLElement; private plain = false;
  constructor(private label: string, private change: (plain: boolean) => void) {}
  onAdd() {
    const box = this.box = document.createElement('div'), button = document.createElement('button');
    box.className = 'maplibregl-ctrl maplibregl-ctrl-group'; button.type = 'button'; button.className = 'contour-toggle';
    button.title = this.label; button.setAttribute('aria-label', this.label); button.setAttribute('aria-pressed', 'false');
    button.innerHTML = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M10 2.5c4.5 0 8 2.6 7.500 7.200-.4 4.200-3.400 7.800-7.700 7.800S2.300 14 2.500 9.600 5.500 2.500 10 2.500Z"/><path d="M10.300 5.600c2.500 0 4.300 1.600 4 4.200-.3 2.400-2 4.400-4.400 4.400s-4.200-2-4.100-4.500 2-4.100 4.500-4.100Z"/><path d="M10.500 8.600c1 0 1.500.6 1.400 1.500s-.8 1.500-1.700 1.500-1.500-.7-1.400-1.600.7-1.400 1.700-1.400Z"/></svg>';
    button.addEventListener('click', () => { this.plain = !this.plain; button.setAttribute('aria-pressed', String(this.plain)); this.change(this.plain); });
    box.append(button); return box;
  }
  onRemove() { this.box?.remove(); }
}
