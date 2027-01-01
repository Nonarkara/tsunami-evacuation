import * as THREE from 'three';
import { buildingRenderHeight, type BuildingPack } from './buildings';
import type { Streets } from './escape-crowd';
import type { streetGrid } from './street-frame';

type Grid = ReturnType<typeof streetGrid>;
type Point = readonly [number, number];

// The street illustration is the only view allowed to assume facade heights.
// Never write these dimensions back to the footprint or terrain layers.
export function streetBlocks(pack:BuildingPack, grid:Grid) {
  return pack.features.flatMap(({geometry,properties})=>{
    const ring = geometry.coordinates[0].slice(0,-1).map(([lng,lat])=>grid.local(lng,lat));
    if (!ring.some(([x,z])=>Math.hypot(x,z)<145)) return [];
    const ground = ring.map(([x,z])=>grid.height(x,z));
    if (!ground.every(Number.isFinite)) return [];
    const seed = Number(properties.osm.split('/')[1]);
    const measured = buildingRenderHeight(properties);
    const floors = measured ? Math.max(1,Math.round(measured/3.4)) : 1 + seed%3;
    return [{ring,seed,floors,base:Math.min(...ground)-.45,plinth:Math.max(...ground)+.12,
      rise:measured || floors*3.25, id:properties.osm}];
  });
}

// Static details share one triangle buffer and one instanced mesh. No per-frame
// geometry creation, including when a paused user turns the camera.
export function streetscape(scene:THREE.Scene,grid:Grid,roads:Streets,pack?:BuildingPack) {
  const roadsNear = roads.nodes.flatMap(([lng,lat,next],i)=>{
    if(next<0)return [];
    const [x,z]=grid.local(lng,lat);
    if(Math.hypot(x,z)>185)return [];
    const [a,b]=grid.local(roads.nodes[next][0],roads.nodes[next][1]);
    const dx=a-x,dz=b-z, squared=dx*dx+dz*dz;
    return squared ? [{x,z,dx,dz,squared,edge:roads.width[i]/2,i}] : [];
  });
  function inRoad(x:number,z:number,margin:number,ignore=-1){
    return roadsNear.some(r=>{
      if(r.i===ignore)return false;
      const t=Math.max(0,Math.min(1,((x-r.x)*r.dx+(z-r.z)*r.dz)/r.squared));
      return Math.hypot(x-r.x-t*r.dx,z-r.z-t*r.dz)<r.edge+margin;
    });
  }
  // The source snapshots can disagree at junctions. Omit conflicting
  // silhouettes rather than shift walls or let a walkway pass through them.
  const blocks=(pack ? streetBlocks(pack,grid) : []).filter(({ring})=>
    !ring.some(([x,z],i)=>{
      const [u,v]=ring[(i+1)%ring.length], steps=Math.ceil(Math.hypot(u-x,v-z));
      for(let k=0;k<steps;k++)if(inRoad(x+(u-x)*k/steps,z+(v-z)*k/steps,1.3))return true;
      return false;
    }));
  const vertices:number[]=[], colors:number[]=[], boxes:THREE.Matrix4[]=[], paints:number[]=[];
  const transform=new THREE.Object3D(), tint=new THREE.Color();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,yaw:number,color:number,pitch=0){
    transform.position.set(x,y,z);
    transform.scale.set(w,h,d);
    transform.rotation.set(pitch,yaw,0,'YXZ');
    transform.updateMatrix();
    boxes.push(transform.matrix.clone()); paints.push(color);
  }
  function face(color:number,...points:number[]){
    vertices.push(...points);
    tint.setHex(color);
    for(let i=0;i<points.length;i+=3) colors.push(tint.r,tint.g,tint.b);
  }
  const plaster=[0xf1dfbc,0xe8d1b8,0xd1e1dc,0xd5c6b1,0xf3ebd8];
  const trim=[0x216761,0x995740,0x40627b,0x905539];
  for(const {ring,base,plinth,rise,seed,floors} of blocks){
    const top=plinth+rise, storey=rise/floors, paint=plaster[seed%5], accent=trim[seed%4];
    const contour=ring.map(([x,z])=>new THREE.Vector2(x,z));
    const sign=THREE.ShapeUtils.isClockWise(contour)?1:-1;
    for(const [i,j,k] of THREE.ShapeUtils.triangulateShape(contour,[])){
      const [a,b]=ring[i],[c,d]=ring[j],[e,f]=ring[k];
      face(0x95887b,a,top,b,c,top,d,e,top,f);
    }
    ring.forEach(([x,z],i)=>{
      const [u,v]=ring[(i+1)%ring.length], length=Math.hypot(u-x,v-z);
      if(length<.01)return;
      const dx=(u-x)/length,dz=(v-z)/length,yaw=Math.atan2(-dz,dx);
      function panel(along:number,out:number,y:number,w:number,h:number,d:number,color:number,pitch=0){
        box(x+dx*along-dz*out*sign,y,z+dz*along+dx*out*sign,w,h,d,yaw,color,pitch*sign);
      }
      face(paint,x,base,z,u,base,v,u,top,v,x,base,z,u,top,v,x,top,z);
      panel(length/2,0,top,length+.16,.24,.38,0xece3d4);
      if(Math.hypot((x+u)/2,(z+v)/2)>85 || length<2.5 || rise<2.8)return;
      const bays=Math.max(1,Math.round(length/3.8)), bay=length/bays;
      panel(length/2,.05,plinth-.14,length,.6,.16,0x887e70);
      for(let level=0;level<floors;level++){
        const y=plinth+level*storey;
        panel(length/2,.07,y+storey-.22,length,.16,.24,0xfff1d5);
        for(let j=0;j<bays;j++){
          const mid=(j+.5)*bay, w=bay*(level?.57:.82), h=storey*(level?.46:.74);
          const center=y+h/2+(level?.88:0);
          panel(mid,.045,center,w+.18,h+.16,.15,0xe9dfcf);
          panel(mid,.14,center,w,h,.055,(j+seed+level)%3?0x27404b:0x526d71);
          panel(mid,.18,center,.058,h,.06,0xa2afb0);
          panel(mid,.18,center+h*.29,w,.05,.06,0xb2bcb8);
          if(!level){
            panel(mid,.64,y+h+.26,bay-.04,.085,1.24,accent,.22);
            panel(mid,1.24,y+h+.05,bay-.04,.19,.06,accent);
            panel(mid-bay*.47,.2,y+storey/2,.19,storey,.38,paint);
          }else{
            panel(mid,.22,center-h/2-.12,w+.35,.12,.5,0xfff4de);
            if((seed+j)%3===0){
              panel(mid,.49,y+.26,bay-.18,.14,1.04,0xe8dfcf);
              panel(mid,.94,y+1.19,bay-.18,.065,.065,0x40494b);
              for(let r=-4;r<=4;r++)panel(mid+r*bay/10,.94,y+.76,.04,.9,.04,0x40494b);
            }
          }
        }
      }
    });
  }

  // Place illustrative street furniture along the road edges. Do not use it
  // for navigation, crowd motion, or water displacement.
  function palm(x:number,z:number,y:number,seed:number){
    const h=4.4+seed%4;
    for(let j=0;j<16;j++){
      const point=(i:number,level:number)=>{
        const r=.18-level*.004, a=i*Math.PI/5;
        return [x+r*Math.cos(a),y+level*h/16,z+r*Math.sin(a)];
      };
      for(let i=0;i<10;i++){
        const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);
        face(j%3?0x876952:0x735946,...a,...b,...c,...a,...c,...d);
      }
    }
    for(let i=0;i<16;i++){
      const angle=i*2.4+seed, dx=Math.cos(angle), dz=Math.sin(angle), lift=.7+i%4*.48;
      const point=(t:number,s:number)=>[x+dx*t*3.2-dz*s,y+h+lift*t*2.1-3*t*t-Math.abs(s)*.48,z+dz*t*3.2+dx*s];
      const green=[0x396031,0x607937,0x436e40,0x768641][i%4];
      for(let j=0;j<12;j++){
        const t=j/12, span=.38*Math.sin(Math.PI*(t+.04));
        for(const side of [-1,1]){
          const a=point(t,0), b=point(t+.1,0), c=point(t+.14,side*span);
          face(green,...a,...b,...c);
        }
      }
    }
  }
  const planted:Point[]=[];
  roads.nodes.forEach(([lon,lat,next],i)=>{
    if(next<0)return;
    const [x,z]=grid.local(lon,lat);
    if(Math.hypot(x,z)>100)return;
    const [a,b]=grid.local(roads.nodes[next][0],roads.nodes[next][1]);
    const length=Math.hypot(a-x,b-z);
    if(length<1)return;
    const dx=(a-x)/length,dz=(b-z)/length,yaw=Math.atan2(-dz,dx), edge=roads.width[i]/2;
    for(const side of [-1,1]){
      const steps=Math.ceil(length/1.8);
      for(let j=0;j<steps;j++){
        const t=length*(j+.5)/steps, u=x+t*dx-side*dz*(edge+.12),v=z+t*dz+side*dx*(edge+.12);
        if(inRoad(u,v,.04,i)) continue;
        const bed=grid.height(u,v);
        box(u,bed+.02,v,length/steps-.018,.25,.28,yaw,j%2?0xbcb7a9:0xb2aea2);
        // Jointed shoulder slabs follow the curb without spanning side roads.
        const sx=u-side*dz*.62,sz=v+side*dx*.62;
        if (!inRoad(sx,sz,.58,i) && Math.hypot(sx,sz)<80) {
          const h=grid.height(sx,sz);
          box(sx,h+.015,sz,length/steps-.016,.22,.96,yaw,(i+j)%3===0?0xb3a895:0xc1b8a7);
        }
        // Reflector stripe inset into the carriageway, interrupted at crossings.
        if(edge>=3) box(u+side*dz*.52,bed+.045,v-side*dx*.52,length/steps-.01,.009,.085,yaw,0xe9debb);
        if(j===2 && length>9){
          for(let slot=0;slot<7;slot++){
            box(u+side*dz*.28+slot*dx*.075,bed+.047,v-side*dx*.28+slot*dz*.075,.048,.018,.21,yaw,0x363c3c);
          }
        }
      }
      const u=x-side*dz*(edge+1.05),v=z+side*dx*(edge+1.05),y=grid.height(u,v);
      if(length<8 || inRoad(u,v,.55) || Math.hypot(u,v)<5 || planted.some(([p,q])=>Math.hypot(u-p,v-q)<11))continue;
      planted.push([u,v]);
      if((i+side)%3===0){
        box(u,y+3.25,v,.14,6.5,.14,yaw,0x626867);
        box(u+dz*side*.86,y+6.5,v-dx*side*.86,.095,.09,1.85,yaw,0x707a78);
        box(u+dz*side*1.7,y+6.43,v-dx*side*1.7,.34,.15,.82,yaw,0x394549);
      }else palm(u,v,y,i);
    }
  });
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const walls=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
  const details=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial(),boxes.length);
  boxes.forEach((matrix,i)=>{details.setMatrixAt(i,matrix);details.setColorAt(i,tint.setHex(paints[i]));});
  walls.castShadow=walls.receiveShadow=details.castShadow=details.receiveShadow=true;
  scene.add(walls,details);
  return {count:blocks.length,details};
}
