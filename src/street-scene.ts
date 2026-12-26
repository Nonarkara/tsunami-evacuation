import * as THREE from 'three';
import { WALKING, type Streets } from './escape-crowd';
import { street, streetGrid } from './street-frame';
import type { Wave } from './wave-data';

export function createStreet(canvas: HTMLCanvasElement, wave: Wave, roads: Streets, view=street) {
  const render = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false});
  render.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(61, 1, .055, 390);
  const grid = streetGrid(wave, roads,view), {local, height} = grid;
  const [x,z] = local(roads.nodes[view.towards][0],roads.nodes[view.towards][1]);
  const heading = Math.atan2(-x,-z);
  // Stand just to one side of the centreline so passers-by never cross the lens.
  const cx = Math.cos(heading)*1.05, cz = -Math.sin(heading)*1.05;
  camera.position.set(cx,height(cx,cz)+street.height,cz);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(-.105,heading+(view === street ? .15 : .32),0);
  scene.background = new THREE.Color(0xd6e6ed);
  scene.fog = new THREE.FogExp2(0xdce8e9,.010);
  // Sky and surface grain provide lighting and scale cues only. They do not
  // displace terrain or change the elevation of the reconstruction.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(350,48,24),new THREE.ShaderMaterial({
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
  scene.add(sun,new THREE.HemisphereLight(0xe3f4ff,0xc7b392,1.8));
  function surface(vertices: number[], indices: number[], material: THREE.Material) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    shape.setIndex(indices);
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(shape,material);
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
  surface(grid.terrain,grid.indices,groundMaterial(0x9aa778,14));
  const time = {value:0};
  const sea = surface(grid.terrain,grid.indices,new THREE.ShaderMaterial({
    side:THREE.DoubleSide, uniforms:{time},
    vertexShader:`varying vec3 point;
      void main(){point=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 point; uniform float time;
      void main(){
        vec2 q=point.xz;
        float ripple=sin(q.x*5.+time+sin(q.y*4.))+sin(q.y*9.-time*1.4+sin(q.x*6.));
        vec3 eye=normalize(cameraPosition-point);
        float reflectance=pow(1.-clamp(abs(eye.y)+ripple*.065,0.,1.),4.);
        vec3 color=mix(vec3(.012,.15,.23),vec3(.22,.58,.71),reflectance);
        color+=.28*smoothstep(1.63,2.,ripple);
        gl_FragColor=vec4(mix(color,vec3(.72,.82,.84),smoothstep(75.,240.,distance(cameraPosition,point))),1.);
        #include <colorspace_fragment>
      }`
  }));
  sea.frustumCulled=false;
  // Subdivide the mapped streets to keep each section close to the terrain.
  const lanes:number[]=[], edges:number[]=[], triangles:number[]=[];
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
        if(j && (col===0 || col===across)) edges.push(...lanes.slice(previous*3,previous*3+3),u,h,v);
        if(j && col) triangles.push(previous-1,previous,k-1,k-1,previous,k);
      }
    }
  });
  surface(lanes,triangles,groundMaterial(0x56616a,65));
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(edges,3)),new THREE.LineBasicMaterial({color:0xf3dfac})));
  const parts=new THREE.InstancedMesh(new THREE.SphereGeometry(1,12,9),matte(0xffffff), 128*18);
  parts.frustumCulled=false;
  scene.add(parts);
  const matrix=new THREE.Object3D(), root=new THREE.Object3D(), color=new THREE.Color();
  function part(x:number,y:number,z:number,w:number,h:number,d:number,angle:number,tint:number){
    matrix.position.set(x,y,z); matrix.rotation.x=angle; matrix.scale.set(w,h,d);
    matrix.updateMatrix();
    parts.setMatrixAt(parts.count,matrix.matrix.premultiply(root.matrix));
    parts.setColorAt(parts.count++,color.setHex(tint));
  }
  const jerseys=[0xeb8322,0x15668a,0xb84732,0xe9bb46,0x127462,0xe6e3d5];
  function person(id:number,x:number,z:number,angle:number,phase:number,running:boolean){
    root.position.set(x,height(x,z)+.03,z);root.rotation.y=angle;root.updateMatrix();
    const shirt=jerseys[id%jerseys.length],skin=[0xb87953,0xd69b70,0x965737][id%3],shorts=0x192b40;
    const lean=running ? .17 : .04;
    // Use the lower shoe for stance. Both feet briefly leave the ground on a run.
    const leg=(side:number)=>{
      const swing=side*Math.sin(phase), thigh=swing*(running ? .78 : .44)+.14;
      const shin=thigh-.27-(running ? .93 : .45)*Math.max(0,side*Math.cos(phase));
      return {swing,thigh,shin,reach:.43*Math.cos(thigh)+.41*Math.cos(shin)};
    };
    const legs=[leg(-1),leg(1)];
    const hip=.055+Math.max(legs[0].reach,legs[1].reach)+(running ? .09*Math.max(0,Math.abs(Math.sin(phase))-.65) : 0);
    part(0,.015,0,.28,.012,.37,0,0x303842);
    part(0,hip+.51,lean,.085,.09,.086,0,skin);
    part(0,hip,0,.165,.135,.126,0,shorts);
    part(0,hip+.27,lean*.55,.203,.324,.132,lean,shirt);
    part(0,hip+.655,lean,.112,.145,.12,0,skin);
    part(0,hip+.728,lean-.025,.119,.099,.128,0,0x211e24);
    for(const side of [-1,1]){
      const {swing,thigh,shin}=legs[side<0 ? 0 : 1];
      const knee=hip-.43*Math.cos(thigh),forward=.43*Math.sin(thigh);
      part(.092*side,hip-.215*Math.cos(thigh),forward/2,.088,.258,.09,-thigh,shorts);
      part(.092*side,knee-.205*Math.cos(shin),forward+.205*Math.sin(shin),.061,.233,.065,-shin,skin);
      part(.092*side,knee-.41*Math.cos(shin),forward+.41*Math.sin(shin)+.045,.073,.055,.141,0,0xeae7dc);
      const arm=-swing*.58-.28, elbow=hip+.47-.30*Math.cos(arm), hand=arm+(running?1.34:.62);
      part(.215*side,hip+.47-.15*Math.cos(arm),lean+.15*Math.sin(arm),.07,.185,.073,-arm,shirt);
      part(.22*side,elbow-.14*Math.cos(hand),lean+.30*Math.sin(arm)+.14*Math.sin(hand),.05,.175,.052,-hand,skin);
    }
  }
  function draw(seconds:number, positions:Float64Array, pace:number, stride:Float32Array){
    const attr=sea.geometry.getAttribute('position');
    grid.water(seconds,attr.array as Float32Array);attr.needsUpdate=true;
    time.value=(seconds-view.cue)*1.6;
    parts.count=0;
    // A symbol can cover several walkers at this scale. Never move them sideways
    // to fill a lane or remove them from the model or the live counts.
    const visible: Array<readonly [number,number]> = [];
    for(let i=0;i<positions.length && parts.count<128*16;i+=3){
      if(positions[i+2]!==WALKING)continue;
      const [u,v]=local(positions[i],positions[i+1]);
      if(Math.hypot(u,v)>100)continue;
      if(visible.some(([x,z])=>(x-u)**2+(z-v)**2 < .55**2))continue;
      visible.push([u,v]);
      const id=i/3;
      person(id,u,v,stride[id*2],(stride[id*2+1]/(pace>2?2.07:1.45)+id*.618)*2*Math.PI,pace>2);
    }
    parts.instanceMatrix.needsUpdate=true;
    if(parts.instanceColor)parts.instanceColor.needsUpdate=true;
    canvas.dataset.moving=String(parts.count/16);
    render.render(scene,camera);
  }
  const resize=new ResizeObserver(()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    render.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();render.render(scene,camera);
  });
  resize.observe(canvas);
  return {draw, turn(radians:number){
    camera.rotation.y+=radians;render.render(scene,camera);
  }, dispose(){
    resize.disconnect();
    for(const item of scene.children) if(item instanceof THREE.Mesh || item instanceof THREE.LineSegments){
      item.geometry.dispose();item.material.dispose();
    }
    parts.dispose();render.dispose();
  }};
}
