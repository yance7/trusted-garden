import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FieldClimate, weatheredSurface } from './field-climate';
import { FieldGeometry, fieldRandom } from './field-geometry';
import { makeWater, waterReflectionLayer } from './field-water';
import { pond, riceBed, swimFish, type FarmWaterControls, type FishPose } from './ripple';
import type { Obstacle } from './state';

const vector = (x: number, y: number, z: number) => new T.Vector3(x,y,z);

function fishBody() {
  const geometry = new FieldGeometry(), sides = 10;
  const sections = [[-.225,.014,.019],[-.156,.028,.040],[-.076,.044,.066],[.026,.052,.075],[.102,.047,.068],[.166,.030,.048],[.208,.009,.017]];
  for (let s = 0; s < sections.length; s++) {
    const [x,w,h] = sections[s];
    for (let j = 0; j < sides; j++) {
      const angle = j * Math.PI * 2 / sides, lift = Math.cos(angle), outward = Math.sin(angle);
      const color = lift > .50 ? 0x4e6259 : lift > -.18 ? 0x949d84 : lift > -.8 ? 0xb5b799 : 0xc6c2a1;
      geometry.vertex(vector(x,h*lift,w*outward),color,.84 + (s % 3) * .07, s / (sections.length - 1), j / sides);
      if (s > 0) {
        const a = (s-1)*sides+j, b = (s-1)*sides+(j+1)%sides;
        geometry.face(a,a+sides,b); geometry.face(b,a+sides,b+sides);
      }
    }
  }
  function fin(points: number[][], color: number) {
    const ids = points.map(([x,y,z],i) => geometry.vertex(vector(x,y,z),color,.68 + i / points.length * .35));
    for (let j=1;j<ids.length-1;j++) geometry.face(ids[0],ids[j],ids[j+1]);
  }
  fin([[-.20,0,0],[-.31,.085,.01],[-.29,.038,.01],[-.265,.004,0],[-.302,-.061,-.01],[-.237,-.036,0]],0x7b7960);
  fin([[-.12,.041,0],[-.077,.097,0],[.016,.11,0],[.044,.066,0]],0x70795f);
  for (const sign of [-1,1]) {
    fin([[.057,-.017,sign*.044],[-.001,-.048,sign*.08],[-.038,-.055,sign*.092],[-.014,-.027,sign*.047]],0x929077);
    const eye = vector(.154,.022,sign*.033);
    geometry.spindle(eye.clone().add(vector(0,-.009,0)),eye.clone().add(vector(0,.010,0)),.009,0x272e28,6);
    geometry.spindle(eye.clone().add(vector(.002,.002,sign*.005)),eye.clone().add(vector(.002,.005,sign*.005)),.0018,0xe4d9ae,4);
  }
  return geometry.finish();
}

function earthenBank() {
  const geometry = new FieldGeometry(), r = fieldRandom(1728);
  const edges: [number,number][] = [];
  const addSide = (ax: number, az: number, bx: number, bz: number, count: number) => {
    for (let i=0;i<count;i++) edges.push([ax+(bx-ax)*i/count,az+(bz-az)*i/count]);
  };
  addSide(-1,-1,1,-1,40); addSide(1,-1,1,1,20); addSide(1,1,-1,1,40); addSide(-1,1,-1,-1,20);
  const contour = [[.20,.012],[.12,.15],[.06,.295],[0,.30],[-.025,.22],[-.14,.155]];
  for (let layer=0;layer<contour.length;layer++) {
    const [margin,y] = contour[layer];
    for (let j=0;j<edges.length;j++) {
      const [ex,ez] = edges[j], jitter = r()*.020;
      const p = vector(riceBed.x + ex*(riceBed.halfWidth+margin+jitter), y + r() * .016, riceBed.z + ez*(riceBed.halfDepth+margin+jitter));
      geometry.vertex(p, layer < 2 ? 0x746848 : layer > 3 ? 0x645843 : 0x91805a,.79+r()*.29, p.x*.54, p.z*.54);
      if (layer>0) {
        const a = (layer-1)*edges.length+j,b = (layer-1)*edges.length+(j+1)%edges.length;
        geometry.face(a,a+edges.length,b); geometry.face(b,a+edges.length,b+edges.length);
      }
    }
  }
  return geometry.finish();
}

function paddyFloor() {
  const floor = new T.PlaneGeometry(riceBed.halfWidth * 2, riceBed.halfDepth * 2, 49, 28); floor.rotateX(-Math.PI/2);
  const position = floor.attributes.position, colors: number[] = [], color = new T.Color(), r = fieldRandom(628);
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i),z=position.getZ(i), furrow=.5+.5*Math.cos((z+.91)*Math.PI*2/.445 + .17*Math.sin(x*3.));
    position.setY(i, .146 + furrow * .021 + r()*.011);
    color.setHex(furrow>.6?0x857352:0x655a45).multiplyScalar(.76+r()*.42); colors.push(color.r,color.g,color.b);
  }
  floor.setAttribute('color',new T.Float32BufferAttribute(colors,3)); floor.computeVertexNormals(); floor.translate(riceBed.x,0,riceBed.z);
  return floor;
}

export const riceGround: Obstacle[] = [
  { name:'Rice shallow mud',min:[-9.47,.09,10.63],max:[-3.66,.174,13.22] },
  { name:'Rice footboard',min:[-3.84,.14,11.53],max:[-3.18,.274,12.41] },
  { name:'Rice north berm',min:[-9.59,.03,13.14],max:[-3.54,.29,13.36] },
  { name:'Rice south berm',min:[-9.59,.03,10.49],max:[-3.54,.29,10.72] },
  { name:'Rice west berm',min:[-9.63,.03,10.65],max:[-9.39,.29,13.20] },
  { name:'Rice east berm',min:[-3.74,.03,10.65],max:[-3.49,.29,13.20] }
];

export function createWetland(climate: FieldClimate, waterNormal: T.Texture | null, wood: T.MeshStandardMaterial | undefined) {
  const group = new T.Group(), meshes: T.Mesh[] = [];
  const add = (mesh: T.Mesh,name: string,layer: string,region: string) => {
    mesh.name=name; Object.assign(mesh.userData,{layer,region,category:'detail',kind:'solid'}); mesh.receiveShadow=true;
    meshes.push(mesh); group.add(mesh); return mesh;
  };
  const surfaces = [makeWater('pond',pond.x,pond.z,pond.radius,pond.radius,pond.level,waterNormal,climate),
    makeWater('rice',riceBed.x,riceBed.z,riceBed.halfWidth,riceBed.halfDepth,riceBed.level,waterNormal,climate)];
  for (let i=0;i<3;i++) surfaces.push(makeWater('aqua',10.45,-8.65+i*1.75,2.64,.465,1.142,waterNormal,climate,i));
  surfaces.forEach(s => { group.add(s.mesh); meshes.push(s.mesh); });

  const bottomGeo=new T.CircleGeometry(2.995,80);bottomGeo.rotateX(-Math.PI/2);
  const bedMaterial=new T.MeshStandardMaterial({color:0x626d52,roughness:.93});
  bedMaterial.onBeforeCompile=shader=>{
    shader.uniforms.uWaterTime=climate.uniforms.uGardenTime;
    shader.vertexShader='varying vec2 vBasinFloor;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBasinFloor=position.xz;');
    shader.fragmentShader=`varying vec2 vBasinFloor;uniform float uWaterTime;
      float gravelNoise(vec2 p){vec3 h=fract(p.xyx*.1031);h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);}
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=vBasinFloor;
      float grains=gravelNoise(floor(p*82.));
      float mottling=.5+.5*sin(p.x*2.5+sin(p.y*3.7))*.65+.22*sin(p.y*7.+p.x);
      float rays=abs(sin(p.x*5.+sin(p.y*6.+uWaterTime*.48))+sin(p.y*6.7+p.x+uWaterTime*.28));
      diffuseColor.rgb*=(.63+mottling*.36)*(.86+.25*grains);
      diffuseColor.rgb+=vec3(.044,.051,.021)*(1.-smoothstep(.04,.21,rays))*(.5+.5*mottling);
    `);
  };bedMaterial.customProgramCacheKey=()=>'submerged-gravel-and-light';
  const basinFloor=new T.Mesh(bottomGeo,bedMaterial);basinFloor.position.set(pond.x,.332,pond.z);
  add(basinFloor,'Fish pond · mineral bed and refracted caustics','base','pond');

  const mud = new T.MeshStandardMaterial({vertexColors:true,roughness:.88,side:T.DoubleSide});
  mud.onBeforeCompile = shader => weatheredSurface(shader,climate,'soil'); mud.customProgramCacheKey=()=>'floodplain-mud';
  add(new T.Mesh(earthenBank(),mud),'Rice · hand-formed earth berm','base','rice').layers.enable(waterReflectionLayer);
  add(new T.Mesh(paddyFloor(),mud),'Rice · submerged furrows','base','rice');
  const boardPieces: T.BufferGeometry[]=[];
  for (let k=0;k<6;k++) boardPieces.push(new T.BoxGeometry(.68,.085,.139).translate(-3.51,.231,11.601+k*.148));
  const boards = mergeGeometries(boardPieces); boardPieces.forEach(g=>g.dispose());
  add(new T.Mesh(boards,wood || new T.MeshStandardMaterial({color:0x786349,roughness:.58})), 'Rice · timber sampling footboard','base','rice');
  const r=fieldRandom(135215);
  const stones = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x948c6d,roughness:.83}),96);
  const temp = new T.Object3D(), color=new T.Color();
  for (let i=0;i<stones.count;i++) {
    const x = riceBed.x +(r()-.5)*riceBed.halfWidth*1.94;
    const z = riceBed.z +(i%2?1:-1)*(riceBed.halfDepth-.07-r()*.19);
    temp.position.set(x,.169+r()*.018,z); temp.rotation.set(r()*.8,r()*6.28,r()*.8);
    const size=.012+r()*.034;temp.scale.set(size*1.42,size*.62,size);temp.updateMatrix();stones.setMatrixAt(i,temp.matrix);
    stones.setColorAt(i,color.setScalar(.54+r()*.52));
  }
  add(stones,'Rice · gravel and exposed silt','base','rice');
  const inlet = new T.Mesh(new T.CylinderGeometry(.037,.040,.36,12,1,true), new T.MeshStandardMaterial({color:0x676f63,metalness:.65,roughness:.48,side:T.DoubleSide}));
  inlet.rotation.z=-Math.PI*.47;inlet.position.set(riceBed.x-riceBed.halfWidth+.02,.31,riceBed.z+riceBed.halfDepth*.57);
  add(inlet,'Rice · irrigation inlet','irrigation','rice');

  const fishMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.54,metalness:.12,side:T.DoubleSide});
  fishMat.onBeforeCompile = shader => {
    shader.uniforms.uFishTime=climate.uniforms.uGardenTime;
    shader.vertexShader = 'uniform float uFishTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float flex = 1. - smoothstep(-.31,.075,position.x);
      transformed.z += sin(uFishTime*6.3+instanceMatrix[3].x*3.+position.x*13.)*.044*flex;
    `);
  };
  const fish = new T.InstancedMesh(fishBody(),fishMat,17); fish.instanceMatrix.setUsage(T.DynamicDrawUsage);
  fish.boundingSphere = new T.Sphere(vector(pond.x,.90,pond.z),3.28);
  const poses: FishPose[] = [];
  for (let i=0;i<fish.count;i++) {
    poses.push({x:pond.x,y:1,z:pond.z,heading:0,wake:0});fish.setColorAt(i,color.setHex(i%3===0?0xc7aa80:i%4===0?0xb1c2b3:0xd5d5bd));
  }
  add(fish,'Fish pond · silver and bronze school','water','pond');
  const bubbles = new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshPhysicalMaterial({color:0xc2dbd1,metalness:.26,roughness:.13,transparent:true,opacity:.57,depthWrite:false}),40);
  bubbles.instanceMatrix.setUsage(T.DynamicDrawUsage);bubbles.boundingSphere=new T.Sphere(vector(pond.x+.76,1.,pond.z+.47),.9);
  add(bubbles,'Fish pond · diffuser bubbles','water','pond');
  let lastUpdate=-1;
  return {
    group,meshes,surfaces,
    update(time: number, weather: string, daylight: number, controls: FarmWaterControls, lite: boolean, waterOn: boolean, feedAge = -1) {
      const bubblesOn = waterOn && controls.aerating;
      bubbles.visible=bubblesOn;
      if (waterOn && (time-lastUpdate > (lite ? 1/16 : 1/30) || time < lastUpdate)) {
        lastUpdate=time;
        for (let i=0;i<fish.count;i++) {
          const p = swimFish(i,time,poses[i],feedAge);
          temp.position.set(p.x,p.y,p.z);temp.rotation.set(0,p.heading,Math.sin(time*1.1+i)*.045);
          temp.scale.setScalar(.82 + (i*7%11)*.042);temp.updateMatrix();fish.setMatrixAt(i,temp.matrix);
        }
        fish.instanceMatrix.needsUpdate=true;
        if (bubblesOn) {
          bubbles.count=lite?22:40;
          for(let i=0;i<bubbles.count;i++) {
            const t=(time*(.53+(i%5)*.043)+i*.618)%1, angle=i*2.4+Math.sin(time+i)*.31, radius=.033+(.055+t*.11)*(i%8)/8;
            temp.position.set(pond.x+.76+Math.cos(angle)*radius,pond.level-.64+t*.68,pond.z+.47+Math.sin(angle)*radius);
            const size=(.007+(i%6)*.0029)*Math.sin(Math.PI*Math.max(.04,t))**.35;
            temp.rotation.set(0,0,0); temp.scale.set(size,size*1.17,size);temp.updateMatrix();bubbles.setMatrixAt(i,temp.matrix);
          }
          bubbles.instanceMatrix.needsUpdate=true;
        }
      }
      for (const s of surfaces) s.update(time,weather,daylight,controls,poses[0],poses[6],lite,feedAge);
    },
    dispose() { surfaces.forEach(s=>s.dispose()); }
  };
}
