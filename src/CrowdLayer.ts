import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as LibreMap } from 'maplibre-gl';
import { ARRIVED, INSIDE, MET } from './escape-crowd';
import { cellAt, type Wave } from './wave-data';

/** One dot for each person of the exercise, standing on the 30 m ground. Shape and tone tell the states apart:
 * amber walks, dark with a pale rim was reached by water, small and pale has not left yet, pale has arrived. */
export class CrowdLayer implements CustomLayerInterface {
  id = 'crowd'; type = 'custom' as const; renderingMode = '3d' as const;
  private map?: LibreMap; private gl?: WebGL2RenderingContext; private program?: WebGLProgram; private buffer?: WebGLBuffer;
  private origin: MercatorCoordinate; private units: number; private data = new Float32Array(0);
  constructor(private wave: Wave) { this.origin = MercatorCoordinate.fromLngLat([wave.west, wave.south], 0); this.units = this.origin.meterInMercatorCoordinateUnits(); }
  onAdd(map: LibreMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map; const gl = this.gl = context as WebGL2RenderingContext, p = gl.createProgram()!;
    const add = (type: number, source: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); };
    add(gl.VERTEX_SHADER, `#version 300 es
in vec4 a_place; uniform mat4 u_matrix; uniform float u_size; flat out int v_state;
void main(){ v_state=int(a_place.w+.5); gl_Position=u_matrix*vec4(a_place.xyz,1.); gl_Position.z-=.0006*gl_Position.w;
 gl_PointSize=u_size*(v_state==${INSIDE}?.55:v_state==${MET}?1.15:1.); }`);
    add(gl.FRAGMENT_SHADER, `#version 300 es
precision mediump float; flat in int v_state; out vec4 colour;
void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard;
 vec3 ink=vec3(.094,.11,.11), paper=vec3(.98,.98,.97), amber=vec3(.961,.62,.043);
 vec3 body=v_state==${MET}?ink:v_state==${INSIDE}||v_state==${ARRIVED}?paper:amber, rim=v_state==${MET}?paper:ink;
 colour=vec4(r>.68?rim:body,1.); }`);
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    this.program = p; this.buffer = gl.createBuffer()!;
  }
  /** `people` holds [lng, lat, state] triples. */
  show(people: Float64Array) {
    const n = people.length / 3, { ground } = this.wave; if (this.data.length !== n * 4) this.data = new Float32Array(n * 4);
    for (let p = 0; p < n; p++) {
      const lng = people[p * 3], lat = people[p * 3 + 1], cell = cellAt(this.wave, lng, lat), sin = Math.sin(lat * Math.PI / 180);
      const x = (lng + 180) / 360, y = .5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
      this.data[p * 4] = (x - this.origin.x) / this.units; this.data[p * 4 + 1] = (y - this.origin.y) / this.units;
      this.data[p * 4 + 2] = (cell === null ? 0 : Math.max(0, ground[cell])) + 3; this.data[p * 4 + 3] = people[p * 3 + 2];
    }
    this.map?.triggerRepaint();
  }
  render(_: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const gl = this.gl, p = this.program, map = this.map; if (!gl || !p || !map || !this.data.length) return;
    const base = args.defaultProjectionData.mainMatrix, m = new Float32Array(16), u = this.units;
    for (let r = 0; r < 4; r++) { m[r] = base[r] * u; m[4 + r] = base[4 + r] * u; m[8 + r] = base[8 + r] * u; m[12 + r] = base[r] * this.origin.x + base[4 + r] * this.origin.y + base[12 + r]; }
    gl.useProgram(p); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer!); gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    const at = gl.getAttribLocation(p, 'a_place'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(gl.getUniformLocation(p, 'u_matrix'), false, m);
    gl.uniform1f(gl.getUniformLocation(p, 'u_size'), map.getPixelRatio() * Math.max(4.5, Math.min(11, 5 + (map.getZoom() - 13.3) * 1.8)));
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.BLEND);
    gl.drawArrays(gl.POINTS, 0, this.data.length / 4);
  }
  onRemove() { const gl = this.gl; if (!gl) return; if (this.buffer) gl.deleteBuffer(this.buffer); if (this.program) gl.deleteProgram(this.program); this.program = undefined; }
}
