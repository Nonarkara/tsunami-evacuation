import { streetscape } from './street-detail';
import type { BuildingPack } from './buildings';
import * as THREE from 'three';
import { footPose, kneePose } from './street-gait';
import { WALKING, type Streets } from './escape-crowd';
import { street, streetGrid, surroundings, walkTrack } from './street-frame';
import type { Wave } from './wave-data';

export function createStreet(canvas: HTMLCanvasElement, wave: Wave, roads: Streets, view=street, pack?:BuildingPack) {
  const render = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false});
  render.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(61, 1, .085, 14500);
  const grid = streetGrid(wave, roads,view), {local, height} = grid;
  const [x,z] = local(roads.nodes[view.towards][0],roads.nodes[view.towards][1]);
  const heading = Math.atan2(-x,-z);
  // Stand just to one side of the centreline so passers-by never cross the lens.
  const cx = Math.cos(heading)*1.05, cz = -Math.sin(heading)*1.05;
  camera.position.set(cx,height(cx,cz)+street.height,cz);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(-.105,heading+(view.eye===556 ? .32 : view.eye===1380 ? .15 : .025),0);
  scene.background = new THREE.Color(0xd6e6ed);
  const air = new THREE.FogExp2(0xdce8e9,.00034);
  const below = new THREE.FogExp2(0x215157,.34);
  scene.fog = air;
  // Sky and surface grain provide lighting and scale cues only. They do not
  // displace terrain or change the elevation of the reconstruction.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(13000,48,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 n=normalize(ray);
        vec2 q=n.xz/max(.04,n.y)*1.15;
        float cloud=noise(q)*.55+noise(q*2.3)*.26+noise(q*5.)*.13+noise(q*11.)*.06;
        vec3 blue=mix(vec3(.85,.89,.86),vec3(.055,.27,.52),smoothstep(0.,.54,n.y));
        vec3 light=mix(blue,vec3(.98,.965,.91),smoothstep(.46,.79,cloud)*smoothstep(.02,.12,n.y));
        gl_FragColor=vec4(light,1.);
        #include <colorspace_fragment>
      }`
  }));
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffecd2,2.3);
  sun.position.set(-40,50,20);
  render.shadowMap.enabled=true;
  render.shadowMap.type=THREE.PCFShadowMap;
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-21,right:21,bottom:-21,top:21,near:12,far:110});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.018;
  sun.shadow.bias=-.0001;
  scene.add(sun,new THREE.HemisphereLight(0xe3f4ff,0xc7b392,1.8));
  function surface(vertices: number[], indices: number[], material: THREE.Material) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    shape.setIndex(indices);
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(shape,material);
    mesh.receiveShadow=true;
    scene.add(mesh);
    return mesh;
  }
  const matte = (color:number) => new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide});
  function groundMaterial(tint:number, grain:number) {
    const material=matte(tint);
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec2 groundUV;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n groundUV=position.xz;');
      shader.fragmentShader='varying vec2 groundUV;\n'+shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p=groundUV*${grain.toFixed(1)};
        float coarse=sin(p.x*.011+sin(p.y*.01))*cos(p.y*.017+sin(p.x*.013));
        float grit=fract(sin(dot(floor(p),vec2(87.1,36.4)))*3578.);
        diffuseColor.rgb*=.84+.13*coarse+.32*grit;
      `);
    };
    material.customProgramCacheKey=()=>String(grain);
    return material;
  }
  const far=surroundings(wave,grid);
  const relief=surface(far.terrain,far.indices,matte(0x63815d));
  relief.receiveShadow=false;
  const track=walkTrack(grid,roads,view.eye);
  const steady=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initialYaw=camera.rotation.y;
  let pan=0, previousWalk=false;
  const land=groundMaterial(0x9aa778,14);
  const ground=surface(grid.terrain,grid.indices,land);
  // Reuse the overview's World Imagery at its own Web Mercator coordinates.
  // Flat photographic colour only. The baked grid still defines every elevation.
  const [lon,lat]=roads.nodes[view.eye], tileCount=2**16;
  const tx=(lng:number)=>(lng+180)*tileCount/360;
  const ty=(latitude:number)=>(1-Math.asinh(Math.tan(latitude*Math.PI/180))/Math.PI)*tileCount/2;
  const left=Math.floor(tx(lon))-1, top=Math.floor(ty(lat))-1;
  const coords:number[]=[];
  for(let i=0;i<grid.terrain.length;i+=3){
    const u=tx(lon+grid.terrain[i]/(111195*Math.cos(lat*Math.PI/180)));
    const v=ty(lat-grid.terrain[i+2]/111195);
    coords.push((u-left)/3,1-(v-top)/3);
  }
  ground.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
  const mosaic=document.createElement('canvas');
  mosaic.width=mosaic.height=768;
  const ctx=mosaic.getContext('2d')!;
  ctx.fillStyle='#9aa778';ctx.fillRect(0,0,768,768);
  const photo=new THREE.CanvasTexture(mosaic);
  photo.colorSpace=THREE.SRGBColorSpace;
  photo.anisotropy=Math.min(8,render.capabilities.getMaxAnisotropy());
  const images:HTMLImageElement[]=[];
  for(let row=0;row<3;row++)for(let column=0;column<3;column++){
    const image=new Image();
    images.push(image);
    image.crossOrigin='anonymous';
    image.onload=()=>{
      ctx.drawImage(image,column*256,row*256,256,256);
      photo.needsUpdate=true;
      if(!land.map){land.map=photo;land.color.setHex(0xffffff);land.needsUpdate=true;}
      render.render(scene,camera);
    };
    image.src='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/16/'+(top+row)+'/'+(left+column);
  }
  const time = {value:0};
  const sea = surface(grid.terrain,grid.indices,new THREE.ShaderMaterial({
    side:THREE.DoubleSide, uniforms:{time},
    vertexShader:`attribute float bed; varying float depth; varying vec3 point;
      void main(){depth=position.y-bed;point=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float depth; varying vec3 point; uniform float time;
      void main(){
        vec2 q=point.xz;
        float swell=sin(dot(q,vec2(.73,1.7))-time*.87);
        float crossWave=sin(dot(q,vec2(-2.3,1.17))+time*.71+swell);
        float fine=sin(dot(q,vec2(6.2,7.6))-time*2.+crossWave+swell);
        vec3 n=normalize(vec3(.07*crossWave+.035*fine,1.,.09*swell+.028*fine));
        vec3 eye=normalize(cameraPosition-point);
        float fresnel=.035+.965*pow(1.-clamp(abs(dot(eye,n)),0.,1.),4.);
        vec3 skyColor=mix(vec3(.56,.74,.8),vec3(.14,.38,.56),abs(n.z)*5.);
        vec3 base=mix(vec3(.13,.32,.32),vec3(.013,.107,.162),smoothstep(.0,1.35,depth));
        vec3 color=mix(base,skyColor,.78*fresnel);
        vec3 halfway=normalize(normalize(vec3(-.8,1.,.4))+eye);
        color+=vec3(1.,.91,.74)*pow(max(0.,dot(n,halfway)),110.);
        float edge=1.-smoothstep(.0,.11,depth);
        color=mix(color,vec3(.78,.86,.84),edge*smoothstep(-1.2,1.,fine+crossWave)*.78);
        gl_FragColor=vec4(mix(color,vec3(.72,.82,.84),smoothstep(75.,240.,distance(cameraPosition,point))),1.);
        #include <colorspace_fragment>
      }`
  }));
  sea.geometry.setAttribute('bed',new THREE.Float32BufferAttribute(grid.terrain.filter((_,i)=>i%3===1),1));
  sea.frustumCulled=false;
  // Subdivide the mapped streets to keep each section close to the terrain.
  const lanes:number[]=[], triangles:number[]=[];
  roads.nodes.forEach(([lng,lat,next],i)=>{
    if(next<0)return;
    const [a,b]=local(lng,lat);
    if(Math.hypot(a,b)>240)return;
    const [c,d]=local(roads.nodes[next][0],roads.nodes[next][1]);
    const length=Math.hypot(c-a,d-b);
    if(!length)return;
    const nx=(b-d)/length,nz=(c-a)/length, steps=Math.ceil(length/.75), across=Math.ceil(roads.width[i]/.75);
    for(let j=0;j<=steps;j++){
      for(let col=0;col<=across;col++){
        const k=lanes.length/3, previous=k-across-1;
        const r=(col/across-.5)*roads.width[i];
        const u=a+(c-a)*j/steps+nx*r,v=b+(d-b)*j/steps+nz*r;
        const h=height(u,v)+.025;
        lanes.push(u,h,v);
        if(j && col) triangles.push(previous-1,previous,k-1,k-1,previous,k);
      }
    }
  });
  surface(lanes,triangles,groundMaterial(0x56616a,65));
  const furniture=streetscape(scene,grid,roads,pack);
  canvas.dataset.buildings=String(furniture.count);
  const limit=128;
  const parts=new THREE.InstancedMesh(new THREE.SphereGeometry(1,12,9),matte(0xffffff),limit*52);
  parts.frustumCulled=false;
  parts.castShadow=true;
  // Taper the garment from the hem through the ribcage to a narrow collar.
  const profile=[[0,-.045],[.17,-.045],[.165,.06],[.151,.14],[.163,.25],
    [.184,.36],[.197,.418],[.178,.456],[.08,.496],[.065,.485],[0,.48]];
  const shirts=new THREE.InstancedMesh(
    new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),20),
    matte(0xffffff),limit);
  shirts.frustumCulled=false;
  shirts.castShadow=true;
  scene.add(parts,shirts);
  const matrix=new THREE.Object3D(), root=new THREE.Object3D(), color=new THREE.Color();
  function part(x:number,y:number,z:number,w:number,h:number,d:number,angle:number,tint:number){
    matrix.position.set(x,y,z); matrix.rotation.set(angle,0,0); matrix.scale.set(w,h,d);
    matrix.updateMatrix();
    parts.setMatrixAt(parts.count,matrix.matrix.premultiply(root.matrix));
    parts.setColorAt(parts.count++,color.setHex(tint));
  }
  function link(x:number,y:number,z:number,Y:number,Z:number,r:number,tint:number){
    part(x,(y+Y)/2,(z+Z)/2,r,Math.hypot(Y-y,Z-z)*.52+r*.38,r,Math.atan2(Z-z,Y-y),tint);
  }
  const jerseys=[0xef9f28,0x206a8c,0xb84732,0xd8c59e,0x177366,0xeee7d4,0x273858,0x994053];
  function person(id:number,x:number,z:number,angle:number,distance:number,running:boolean,speed:number){
    const scale=.92+.16*((id*137%103)/103), wide=.9+.22*(id*37%89)/89;
    root.position.set(x,height(x,z)+.03,z);
    root.rotation.y=angle;root.scale.set(scale*wide,scale,scale);root.updateMatrix();
    const shirt=jerseys[id%jerseys.length],skin=[0xb87953,0xd69b70,0x965737,0xbc815c,0x854832][id%5];
    const shorts=[0x182434,0x33404a,0x253745][id%3],hair=id%3===0?0x38231c:0x19191d;
    const style=(id*53%97)/96;
    const cycle=scale*(running?2.04:1.29)*(.94+.12*style);
    const step=distance+cycle*(id*.618%1);
    const feet=[footPose(step,cycle,running,false),footPose(step,cycle,running,true)];
    const motion=Math.min(1,speed/(running?2:1));
    for(const foot of feet){
      foot.lift*=motion; foot.travel*=motion; foot.pitch*=motion; foot.arm*=motion;
    }
    const bounce=.5-.5*Math.cos(4*Math.PI*(step/cycle-.15));
    let hip=.85+motion*((running ? -.024 : .02)+(running ? .085 : .032)*bounce);
    const dx=Math.sin(angle)*scale, dz=Math.cos(angle)*scale;
    const ankles=feet.map(f=>{
      const slope=(height(x+dx*f.travel,z+dz*f.travel)-height(x,z))/scale;
      const y=.082+f.lift+slope;
      hip=Math.min(hip,y+Math.sqrt(Math.max(0,.856**2-f.travel**2)));
      return y;
    });
    const lean=motion*(running ? .13+.08*style : .04+.032*style), chest=lean*.4, head=lean*.58+.028;
    const twist=feet[0].arm*(running ? .052 : .027);
    part(0,hip-.012,0,.15,.108,.102,0,shorts);
    matrix.position.set(0,hip+.03,0);
    matrix.rotation.set(lean,twist,twist*.26);
    matrix.scale.set(1,1,.68);
    matrix.updateMatrix();
    shirts.setMatrixAt(shirts.count,matrix.matrix.premultiply(root.matrix));
    shirts.setColorAt(shirts.count++,color.setHex(shirt));
    part(0,hip+.514,head-.04,.064,.088,.065,lean,skin);
    part(0,hip+.656,head,.092,.121,.107,0,skin);
    part(0,hip+.605,head+.039,.077,.073,.077,0,skin);
    part(0,hip+.708,head-.018,.101,.084,.115,-.16,hair);
    if(id%4===0)part(0,hip+.657,head-.129,.06,.098,.052,-.3,hair);
    part(0,hip+.635,head+.107,.016,.025,.022,0,skin);
    part(0,hip+.602,head+.111,.027,.005,.005,0,0x693a2c);
    if(id%3===1)part(0,hip+.72,head+.103,.105,.012,.091,.07,shorts);
    for(let i=0;i<2;i++){
      const side=i?1:-1, legX=.09*side;
      const f=feet[i], ankle=ankles[i], knee=kneePose(hip-ankle,f.travel);
      const y=hip-knee.drop,k=knee.forward;
      const hem=hip-knee.drop*.68;
      link(legX,hip,0,hem,k*.68,.087,shorts);
      link(legX,hem,k*.68,y,k,.065,skin);
      part(legX,y,k,.059,.069,.06,0,skin);
      link(legX,y,k,ankle,f.travel,.047,skin);
      link(legX,y,k,y*.45+ankle*.55,k*.45+f.travel*.55,.059,skin);
      const shoe=f.travel+.052*Math.cos(f.pitch);
      part(legX,ankle-.016,shoe,.055,.052,.134,f.pitch,shorts);
      part(legX,ankle-.057,shoe,.059,.022,.138,f.pitch,0xeee6cf);
      const shoulder=hip+.441, origin=chest+side*twist;
      const arm=f.arm*(running ? .55+.24*style : .38)-.1-.19*motion;
      const hand=arm+.32+motion*(running?.96+.28*style:.17);
      const elbow=shoulder-.29*Math.cos(arm), ez=origin+.29*Math.sin(arm);
      const wrist=elbow-.253*Math.cos(hand), wz=ez+.253*Math.sin(hand);
      const ax=side*.19;
      link(ax,shoulder,origin,elbow,ez,.052,skin);
      part(side*.165,shoulder,origin,.068,.067,.076,0,shirt);
      link(ax,shoulder+.015,origin,(shoulder+elbow)/2,(origin+ez)/2,.065,shirt);
      link(ax,elbow,ez,wrist,wz,.045,skin);
      part(ax,wrist,wz,.042,.062,.04,-hand,skin);
      part(side*.037,hip+.659,head+.095,.012,.007,.009,0,hair);
      part(side*.038,hip+.677,head+.087,.021,.005,.012,0,hair);
      part(side*.09,hip+.643,head,.017,.029,.019,0,skin);
    }
  }
  function draw(seconds:number, positions:Float64Array, pace:number, stride:Float32Array,walkingFor?:number){
    const walking=walkingFor!==undefined;
    if(walking!==previousWalk)pan=0;
    previousWalk=walking;
    const pose=walking ? track.pose(walkingFor,steady,pace) : null;
    const px=pose?.x??cx, pz=pose?.z??cz;
    camera.position.set(px,pose?.y??(height(cx,cz)+street.height),pz);
    camera.rotation.y=(pose?.yaw??initialYaw)+pan;
    sky.position.copy(camera.position);
    sun.position.set(px-40,50,pz+20);
    sun.target.position.set(px,0,pz);
    sun.target.updateMatrixWorld();
    canvas.dataset.distance=String((pose?.d??0).toFixed(2));
    canvas.dataset.ground=String(height(px,pz).toFixed(2));
    const attr=sea.geometry.getAttribute('position');
    grid.water(seconds,attr.array as Float32Array);attr.needsUpdate=true;
    const submerged=grid.surfaceAt(px,pz,attr.array as Float32Array)>=camera.position.y;
    scene.fog=submerged ? below : air;
    scene.background=scene.fog.color;
    sky.visible=sea.visible=!submerged;
    time.value=(seconds-view.cue)*1.6;
    parts.count=shirts.count=0;
    // A symbol can cover several walkers at this scale. Never move them sideways
    // to fill a lane or remove them from the model or the live counts.
    const visible: Array<readonly [number,number]> = [];
    for(let i=0;i<positions.length && visible.length<limit;i+=3){
      if(positions[i+2]!==WALKING)continue;
      const [u,v]=local(positions[i],positions[i+1]);
      if(Math.hypot(u-px,v-pz)>105)continue;
      if(visible.some(([x,z])=>(x-u)**2+(z-v)**2 < .55**2))continue;
      visible.push([u,v]);
      const id=i/3;
      person(id,u,v,stride[id*2],stride[id*2+1],pace>2,stride[positions.length/3*2+id]??pace);
    }
    shirts.instanceMatrix.needsUpdate=true;
    if(shirts.instanceColor)shirts.instanceColor.needsUpdate=true;
    parts.instanceMatrix.needsUpdate=true;
    if(parts.instanceColor)parts.instanceColor.needsUpdate=true;
    canvas.dataset.moving=String(visible.length);
    render.render(scene,camera);
    return submerged;
  }
  const resize=new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    render.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();render.render(scene,camera);
  });
  resize.observe(canvas);
  return {draw, turn(radians:number){
    pan+=radians;camera.rotation.y+=radians;render.render(scene,camera);
  }, dispose(){
    resize.disconnect();
    for(const image of images)image.onload=null;
    photo.dispose();sun.shadow.dispose();
    for(const item of scene.children) if(item instanceof THREE.Mesh || item instanceof THREE.LineSegments){
      item.geometry.dispose();item.material.dispose();
    }
    furniture.details.dispose();parts.dispose();shirts.dispose();render.dispose();
  }};
}
