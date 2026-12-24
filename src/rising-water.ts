import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as LibreMap } from 'maplibre-gl';
import { WATER_DEEP, WATER_SHALLOW } from './water-depth';

/** 30 m bare ground baked by scripts/khao-lak-2004/bake_ground.py. Row 0 is the south edge. */
export type GroundGrid = { rows: number; cols: number; west: number; south: number; step: number; /** decimetres */ dm: Int16Array };
export function decodeGround(buffer: ArrayBuffer): GroundGrid {
  const v = new DataView(buffer);
  if (buffer.byteLength < 32) throw new Error('Ground file is incomplete.');
  const rows = v.getInt32(0, true), cols = v.getInt32(4, true), [west, south, step] = [8, 16, 24].map(o => v.getFloat64(o, true));
  if (rows < 2 || cols < 2 || buffer.byteLength !== 32 + rows * cols * 2) throw new Error('Ground file is incomplete.');
  return { rows, cols, west, south, step, dm: new Int16Array(buffer.slice(32)) };
}
export async function loadGround(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) throw new Error('Ground file is unavailable.');
  return decodeGround(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
export function groundAt(g: GroundGrid, [lng, lat]: [number, number]) {
  const i = Math.floor((lng - g.west) / g.step), j = Math.floor((lat - g.south) / g.step);
  return i < 0 || j < 0 || i >= g.cols || j >= g.rows ? null : Math.max(0, g.dm[j * g.cols + i] / 10);
}
/** Highest level the exercise can show, decimetres, and the mark for ground no level reaches. */
const TOP = 200; export const NEVER = 400;
/** The lowest sea level, in decimetres, at which water from the open sea reaches each cell: the highest
 * ground on the easiest way in. A hollow behind a ridge stays dry until the ridge is overtopped. */
export function reachedAt(g: GroundGrid) {
  const { rows, cols, dm } = g, at = new Int16Array(rows * cols).fill(NEVER), wait: number[][] = Array.from({ length: TOP + 1 }, () => []);
  for (let j = 0; j < rows; j++) if (dm[j * cols] < 0) { at[j * cols] = 0; wait[0].push(j * cols); }
  for (let level = 0; level <= TOP; level++) for (const list = wait[level]; list.length;) {
    const c = list.pop()!, i = c % cols;
    if (at[c] !== level) continue;
    for (const n of [i ? c - 1 : -1, i < cols - 1 ? c + 1 : -1, c - cols, c + cols]) {
      if (n < 0 || n >= dm.length) continue;
      const next = Math.max(level, dm[n]);
      if (next <= TOP && next < at[n]) { at[n] = next; wait[next].push(n); }
    }
  }
  return at;
}
/** Still water at one chosen level over real ground. It shows which land lies below that level and is open
 * to the sea. It has no speed, no arrival time and no wave: it is an illustration, not a flood forecast. */
export class RisingWaterLayer implements CustomLayerInterface {
  id = 'rising-water'; type = 'custom' as const; renderingMode = '3d' as const;
  private map?: LibreMap; private gl?: WebGL2RenderingContext; private program?: WebGLProgram;
  private place?: WebGLBuffer; private index?: WebGLBuffer; private count = 0; private level?: number; private scale = 10;
  private origin: MercatorCoordinate; private units: number;
  constructor(private ground: GroundGrid, private onFailure: (message: string) => void) {
    this.origin = MercatorCoordinate.fromLngLat([ground.west, ground.south], 0); this.units = this.origin.meterInMercatorCoordinateUnits();
  }
  onAdd(map: LibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map; const gl = this.gl = context as WebGL2RenderingContext, g = this.ground, p = gl.createProgram()!;
    const add = (type: number, source: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); };
    add(gl.VERTEX_SHADER, `#version 300 es
in vec4 a_place; uniform mat4 u_matrix; uniform float u_level; out float v_ground; out float v_reached;
void main(){ v_ground=a_place.z; v_reached=a_place.w; gl_Position=u_matrix*vec4(a_place.xy,u_level,1.); }`);
    add(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in float v_ground; in float v_reached; uniform float u_level; uniform float u_scale; out vec4 colour;
void main(){ float over=u_level-max(v_reached,v_ground); if(over<0.) discard;
 float t=clamp((u_level-max(v_ground,0.))/u_scale,0.,1.);
 vec4 c=mix(vec4(${WATER_SHALLOW.rgb.join(',')},.62),vec4(${WATER_DEEP.rgb.join(',')},${WATER_DEEP.alpha}),t);
 float edge=(1.-smoothstep(0.,1.6*fwidth(over)+.02,over))*step(.2,u_level); c=mix(c,vec4(.97,.98,.96,.95),edge);
 colour=vec4(c.rgb*c.a,c.a); }`);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); this.onFailure('Water program could not link'); return; }
    this.program = p; const reach = reachedAt(g), place = new Float32Array(g.rows * g.cols * 4), index = new Uint32Array((g.rows - 1) * (g.cols - 1) * 6); this.count = 0;
    for (let j = 0, c = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++, c++) {
      const m = MercatorCoordinate.fromLngLat([g.west + (i + .5) * g.step, g.south + (j + .5) * g.step], 0);
      place.set([(m.x - this.origin.x) / this.units, (m.y - this.origin.y) / this.units, g.dm[c] / 10, reach[c] / 10], c * 4);
      if (j < g.rows - 1 && i < g.cols - 1 && Math.min(reach[c], reach[c + 1], reach[c + g.cols], reach[c + g.cols + 1]) <= TOP) { index.set([c, c + 1, c + g.cols, c + 1, c + g.cols + 1, c + g.cols], this.count); this.count += 6; }
    }
    this.place = gl.createBuffer()!; this.index = gl.createBuffer()!; gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.place); gl.bufferData(gl.ARRAY_BUFFER, place, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index.subarray(0, this.count), gl.STATIC_DRAW);
  }
  /** Metres above mean sea level; undefined hides the water. `scale` is the depth drawn darkest. */
  show(level: number | undefined, scale: number) { if (level === this.level && scale === this.scale) return; this.level = level; this.scale = Math.max(1, scale); this.map?.triggerRepaint(); }
  render(_: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const gl = this.gl, p = this.program; if (!gl || !p || this.level === undefined) return;
    const base = args.defaultProjectionData.mainMatrix, m = new Float32Array(16), u = this.units;
    for (let r = 0; r < 4; r++) { m[r] = base[r] * u; m[4 + r] = base[4 + r] * u; m[8 + r] = base[8 + r] * u; m[12 + r] = base[r] * this.origin.x + base[4 + r] * this.origin.y + base[12 + r]; }
    gl.useProgram(p); gl.bindVertexArray(null); const at = gl.getAttribLocation(p, 'a_place');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.place!); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index!);
    gl.uniformMatrix4fv(gl.getUniformLocation(p, 'u_matrix'), false, m); gl.uniform1f(gl.getUniformLocation(p, 'u_level'), this.level); gl.uniform1f(gl.getUniformLocation(p, 'u_scale'), this.scale);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }
  onRemove() { const gl = this.gl; if (!gl) return; if (this.place) gl.deleteBuffer(this.place); if (this.index) gl.deleteBuffer(this.index); if (this.program) gl.deleteProgram(this.program); this.program = undefined; }
}
