import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as LibreMap } from 'maplibre-gl';
import { DRY, between, type Wave } from './wave-data';

/** Metres above (or below) the usual sea, and the colour the surface takes there. */
export const RAMP: readonly [number, string][] = [[-3, '#cfe0dc'], [0, '#6fa9bf'], [4, '#23698f'], [8, '#0c3350']];
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

/** The modelled water surface at its true height. Heights are not exaggerated; only the light on the
 * surface is, so that a front a few metres high can be seen from the air. White marks steep fronts. */
export class WaveSurfaceLayer implements CustomLayerInterface {
  id = 'wave-2004'; type = 'custom' as const; renderingMode = '3d' as const;
  private map?: LibreMap; private gl?: WebGL2RenderingContext; private program?: WebGLProgram;
  private buffers: WebGLBuffer[] = []; private index?: WebGLBuffer; private count = 0;
  private origin: MercatorCoordinate; private units: number; private pair = [-1, -1]; private mix = 0;
  private data: [Float32Array, Float32Array];
  constructor(private wave: Wave, private onFailure: () => void) {
    this.origin = MercatorCoordinate.fromLngLat([wave.west, wave.south], 0);
    this.units = this.origin.meterInMercatorCoordinateUnits();
    this.data = [new Float32Array(wave.rows * wave.cols * 2), new Float32Array(wave.rows * wave.cols * 2)];
  }
  onAdd(map: LibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map; const gl = this.gl = context as WebGL2RenderingContext, w = this.wave;
    const compile = (type: number, source: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); return s; };
    const stops = RAMP.map(([, c]) => `vec3(${rgb(c).map(n => n.toFixed(4)).join(',')})`), p = gl.createProgram()!;
    const vs = compile(gl.VERTEX_SHADER, `#version 300 es
in vec3 a_place; in vec2 a_from; in vec2 a_to; uniform mat4 u_matrix; uniform float u_mix; out float v_level; out float v_depth; out float v_slope;
void main(){ vec2 s=mix(a_from,a_to,u_mix); v_level=s.x; v_slope=s.y; v_depth=s.x-a_place.z; gl_Position=u_matrix*vec4(a_place.xy,s.x,1.); }`);
    const fs = compile(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in float v_level; in float v_depth; in float v_slope; out vec4 colour;
void main(){ if(v_depth<.03) discard;
 vec3 c=v_level<${RAMP[1][0].toFixed(1)}?mix(${stops[0]},${stops[1]},clamp((v_level+3.)/3.,0.,1.)):v_level<4.?mix(${stops[1]},${stops[2]},v_level/4.):mix(${stops[2]},${stops[3]},clamp((v_level-4.)/4.,0.,1.));
 c*=clamp(1.-v_slope*9.,.78,1.18); c=mix(c,vec3(.97,.98,.96),smoothstep(.02,.05,abs(v_slope)));
 float a=smoothstep(.03,.3,v_depth)*.86; colour=vec4(c*a,a); }`);
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.onFailure(); return; }
    this.program = p;
    const place = new Float32Array(w.rows * w.cols * 3), index = new Uint32Array((w.rows - 1) * (w.cols - 1) * 6);
    for (let j = 0, c = 0; j < w.rows; j++) for (let i = 0; i < w.cols; i++, c++) {
      const m = MercatorCoordinate.fromLngLat([w.west + (i + .5) * w.step, w.south + (j + .5) * w.step], 0);
      place.set([(m.x - this.origin.x) / this.units, (m.y - this.origin.y) / this.units, w.ground[c]], c * 3);
      if (j < w.rows - 1 && i < w.cols - 1) index.set([c, c + 1, c + w.cols, c + 1, c + w.cols + 1, c + w.cols], this.count), this.count += 6;
    }
    this.buffers = [0, 1, 2].map(() => gl.createBuffer()!); this.index = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[0]); gl.bufferData(gl.ARRAY_BUFFER, place, gl.STATIC_DRAW);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    this.pair = [-1, -1];
  }
  /** Surface height and its slope towards the light (from the north-west) for one frame. */
  private fill(target: Float32Array, frame: number) {
    const { rows, cols, ground, surface, step } = this.wave, o = frame * rows * cols, d = step * 111195 * 2;
    const level = (c: number) => surface[o + c] === DRY ? ground[c] - .4 : surface[o + c] / 10;
    for (let j = 0, c = 0; j < rows; j++) for (let i = 0; i < cols; i++, c++) {
      target[c * 2] = level(c); let slope = 0;
      const e = c + 1, w = c - 1, n = c + cols, s = c - cols;
      if (i && j && i < cols - 1 && j < rows - 1 && [c, e, w, n, s].every(k => surface[o + k] !== DRY && surface[o + k] / 10 - ground[k] > .5))
        slope = ((level(e) - level(w)) * .8 - (level(n) - level(s)) * .6) / d;
      target[c * 2 + 1] = slope;
    }
  }
  show(seconds: number) {
    const { a, b, t } = between(this.wave, seconds), gl = this.gl; this.mix = t;
    if (gl && this.program && (a !== this.pair[0] || b !== this.pair[1])) {
      [a, b].forEach((frame, k) => { this.fill(this.data[k], frame); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[k + 1]); gl.bufferData(gl.ARRAY_BUFFER, this.data[k], gl.DYNAMIC_DRAW); });
      this.pair = [a, b];
    }
    this.map?.triggerRepaint();
  }
  render(_: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const gl = this.gl, p = this.program; if (!gl || !p || this.pair[0] < 0) return;
    const base = args.defaultProjectionData.mainMatrix, m = new Float32Array(16), u = this.units;
    for (let r = 0; r < 4; r++) { m[r] = base[r] * u; m[4 + r] = base[4 + r] * u; m[8 + r] = base[8 + r] * u; m[12 + r] = base[r] * this.origin.x + base[4 + r] * this.origin.y + base[12 + r]; }
    gl.useProgram(p); gl.bindVertexArray(null);
    (['a_place', 'a_from', 'a_to'] as const).forEach((name, k) => { const at = gl.getAttribLocation(p, name); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[k]); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, k ? 2 : 3, gl.FLOAT, false, 0, 0); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index!);
    gl.uniformMatrix4fv(gl.getUniformLocation(p, 'u_matrix'), false, m); gl.uniform1f(gl.getUniformLocation(p, 'u_mix'), this.mix);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }
  onRemove() { const gl = this.gl; if (!gl) return; [...this.buffers, this.index].forEach(b => b && gl.deleteBuffer(b)); if (this.program) gl.deleteProgram(this.program); this.program = undefined; }
}
