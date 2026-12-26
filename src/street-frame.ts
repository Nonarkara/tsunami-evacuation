import { between, DRY, type Wave } from './wave-data';
import type { Streets } from './escape-crowd';

// A camera on the road towards site 5, looking back down the same edge.
// The cue is a frame in this particular reconstruction, never a warning time.
export const street = { eye: 1380, towards: 1409, cue: 9640, delayMinutes: 30, height: 1.65 };

export const runStreet = { ...street, eye: 556, towards: 581, cue: 9861 };

export function streetGrid(w: Wave, roads: Streets, view=street) {
  const [lon, lat] = roads.nodes[view.eye];
  const east = 111195 * Math.cos(lat * Math.PI / 180), north = 111195;
  const local = (lng: number, latitude: number) => [(lng - lon) * east, (lat - latitude) * north] as const;
  const dx = east * w.step, dz = north * w.step;
  const [x0, z0] = local(w.west + w.step / 2, w.south + w.step / 2);
  const height = (x: number, z: number) => {
    const i = (x - x0) / dx, j = (z0 - z) / dz;
    const a = Math.floor(i), b = Math.floor(j), c = b * w.cols + a;
    const u = i - a, v = j - b, h = w.ground;
    // Match the two triangles in WaveSurfaceLayer, including their shared diagonal.
    return u + v <= 1 ? h[c] * (1-u-v) + h[c+1] * u + h[c+w.cols] * v
      : h[c+w.cols+1] * (u+v-1) + h[c+1] * (1-v) + h[c+w.cols] * (1-u);
  };
  const cells: number[] = [], terrain: number[] = [], indices: number[] = [];
  const midX = Math.round(-x0 / dx), midY = Math.round(z0 / dz);
  const west = Math.max(0, midX - 14), eastEdge = Math.min(w.cols-1, midX + 14);
  const south = Math.max(0, midY - 14), end = Math.min(w.rows-1, midY + 14), stride = eastEdge-west+1;
  for (let j=south; j<=end; j++) for (let i=west; i<=eastEdge; i++) {
    const c = j*w.cols+i, k = cells.length;
    cells.push(c);
    terrain.push(x0+i*dx, w.ground[c], z0-j*dz);
    if (i<eastEdge && j<end) indices.push(k,k+1,k+stride,k+1,k+stride+1,k+stride);
  }
  function water(seconds: number, positions: Float32Array) {
    const {a,b,t} = between(w, seconds), size = w.rows*w.cols;
    const level = (f: number, c: number) => {
      const value = w.surface[f*size+c];
      return value === DRY ? w.ground[c] - .4 : value / 10;
    };
    cells.forEach((c,k) => { positions[k*3+1] = level(a,c)*(1-t) + level(b,c)*t; });
  }
  return {local, height, terrain, indices, water};
}
