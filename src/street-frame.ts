import { between, DRY, type Wave } from './wave-data';
import type { Streets } from './escape-crowd';

// A camera on the road towards site 5, looking back down the same edge.
// The cue is a frame in this particular reconstruction, never a warning time.
export const street = { eye: 16, towards: 29, area: 1, site: 5, cue: 9640, delayMinutes: 30, height: 1.65 };

export const runStreet = { ...street, eye: 249, towards: 261, area: 2, site: 2, cue: 9861 };

export const cameras = [street, runStreet,
  {...street,eye:1380,towards:1409}, {...runStreet,eye:556,towards:581}];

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
  // Sample the same two triangles sent to the GPU, at the actual eye offset.
  function surfaceAt(x:number,z:number,positions:Float32Array){
    const i=(x-x0)/dx-west, j=(z0-z)/dz-south;
    const a=Math.floor(i), b=Math.floor(j), u=i-a, v=j-b;
    const k=(b*stride+a)*3+1, row=stride*3;
    return u+v<=1 ? positions[k]*(1-u-v)+positions[k+3]*u+positions[k+row]*v
      : positions[k+row+3]*(u+v-1)+positions[k+3]*(1-v)+positions[k+row]*(1-u);
  }
  return {local, height, terrain, indices, water, surfaceAt};
}

// A short travelling shot on the existing network, independent of the
// evacuation solver. Arc length, never frame count, determines the camera.
export function walkTrack(grid:ReturnType<typeof streetGrid>, roads:Streets, eye:number) {
  const points=[{x:0,z:0,d:0}];
  let node=eye;
  while(points.at(-1)!.d<100){
    const next=roads.nodes[node][2];
    if(next<0 || next>=node)break;
    const [x,z]=grid.local(roads.nodes[next][0],roads.nodes[next][1]);
    const last=points.at(-1)!;
    const d=last.d+Math.hypot(x-last.x,z-last.z);
    if(d>last.d)points.push({x,z,d});
    node=next;
  }
  const length=Math.min(96,points.at(-1)!.d);
  function point(distance:number){
    const d=Math.max(0,Math.min(distance,length));
    const i=points.findIndex(p=>p.d>=d);
    if(i<=0)return points[0];
    const a=points[i-1],b=points[i],t=(d-a.d)/(b.d-a.d);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,d};
  }
  function pose(seconds:number,steady:boolean,pace=1.35){
    const p=point(seconds*pace),a=point(p.d-2),b=point(p.d+2);
    const yaw=Math.atan2(a.x-b.x,a.z-b.z);
    const running=pace>2;
    const step=p.d*Math.PI/(running?1.02:.74);
    const ease=steady?0:Math.min(1,p.d,length-p.d);
    const offset=.85+.023*ease*Math.sin(step);
    const x=p.x+Math.cos(yaw)*offset,z=p.z-Math.sin(yaw)*offset;
    const ground=grid.height(x,z);
    return {x,z,yaw,ground,d:p.d,y:ground+street.height+(running?.033:.016)*ease*Math.sin(2*step)};
  }
  return {length,pose};
}

// The near surface and distant ridges meet on exactly the same DEM samples.
// Omit the central patch so it never competes with the animated surface.
export function surroundings(w:Wave,grid:ReturnType<typeof streetGrid>){
  const terrain:number[]=[], indices:number[]=[];
  const [x0,z0]=grid.local(w.west+w.step/2,w.south+w.step/2);
  const [x1,z1]=grid.local(w.west+1.5*w.step,w.south+1.5*w.step);
  const left=Math.round((grid.terrain[0]-x0)/(x1-x0));
  const bottom=Math.round((grid.terrain[2]-z0)/(z1-z0));
  const right=Math.round((grid.terrain.at(-3)!-x0)/(x1-x0));
  const top=Math.round((grid.terrain.at(-1)!-z0)/(z1-z0));
  for(let j=0;j<w.rows;j++)for(let i=0;i<w.cols;i++){
    const k=j*w.cols+i;
    terrain.push(x0+i*(x1-x0),w.ground[k],z0+j*(z1-z0));
    if(i===w.cols-1||j===w.rows-1||(i>=left&&i<right&&j>=bottom&&j<top))continue;
    indices.push(k,k+1,k+w.cols,k+1,k+w.cols+1,k+w.cols);
  }
  return {terrain,indices};
}
