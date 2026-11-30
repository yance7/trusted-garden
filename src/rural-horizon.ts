import * as T from 'three';
import { fieldRandom } from './field-geometry';
import { waterReflectionLayer } from './field-water';

const smooth=(a:number,b:number,x:number)=>T.MathUtils.smoothstep(x,a,b);

function terrainHeight(x:number,z:number) {
  const r=Math.hypot(x,z),foot=Math.max(Math.abs(x)-19,Math.abs(z)-15.5);
  const hills = .52+.21*Math.sin(x*.040+z*.013)+.15*Math.sin(z*.066-x*.016+1.7)+.10*Math.sin(x*.094+z*.073);
  const ridge = 4.2 + 8.6 * Math.pow(.5+.5*Math.sin(x*.032-z*.025),1.4) + 13.2*hills;
  return -.08 + smooth(2,29,foot) * (hills-.46)*2.2 + smooth(45,135,r)*hills*10 + smooth(110,212,r)*ridge;
}

// The four tree portraits are drawn from a branching skeleton. Small leaf clusters keep their negative spaces at the skyline.
function shelterbeltAtlas() {
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=384;
  const ctx=canvas.getContext('2d')!;
  for(let tree=0;tree<4;tree++){
    const r=fieldRandom(86745+tree*1929),offset=tree*256;
    ctx.save();ctx.translate(offset,0);
    ctx.beginPath();ctx.rect(2,1,252,382);ctx.clip();
    const tall=tree===2, crownX=tree===0?119:tree===3?135:128, crownY=tall?167:188;
    const rx=tall?52:tree===1?82:91,ry=tall?135:tree===3?96:117;
    type Lobe={x:number;y:number;r:number;light:number};
    const lobes:Lobe[]=[];
    for(let i=0;i<121;i++){
      const a=i*2.39996,rad=Math.sqrt((i+.4)/121)*(.85+.14*r());
      const profile=1+.073*Math.sin(5*a+tree)+.046*Math.cos(9*a+1);
      const x=crownX+Math.cos(a)*rx*rad*profile+(r()-.5)*9;
      const y=crownY+Math.sin(a)*ry*rad*profile+(r()-.5)*11;
      lobes.push({x,y,r:(tall?9:12)+r()*8,light:r()});
    }
    const stroke=(x:number,y:number,mx:number,my:number,ex:number,ey:number,width:number,color:string)=>{
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(mx,my,ex,ey);ctx.stroke();
    };
    stroke(128,381,124,313,crownX+3,crownY-48,tall?7:11,'#575b4b');
    stroke(125,380,123,314,crownX+1,crownY-45,tall?2:3,'#79785e');
    for(let i=0;i<lobes.length;i+=3) {
      const l=lobes[i],baseY=tree===3?310:287,midX=(128+l.x)*.5,midY=baseY*.55+l.y*.45;
      stroke(128,baseY,midX,midY+12,l.x,l.y,2.5+r()*2.1,'#5c604f');
    }
    const colors=tree===3?['#445b4c','#536a50','#68794e','#81905e']:tree===0?['#384d43','#4a6150','#5c7256','#7e8c66']:['#3c5345','#4e654e','#627754','#7e8c5f'];
    // Each lobe has an occluded lower half and picked-out leaflets on its sunward shoulder.
    for(const l of lobes){
      for(let layer=0;layer<4;layer++){
        ctx.fillStyle=colors[layer];
        const count=layer===0?54:layer===1?30:layer===2?18:8;
        for(let i=0;i<count;i++){
          const a=r()*Math.PI*2,d=Math.sqrt(r())*l.r*(1.-layer*.11);
          const x=l.x+Math.cos(a)*d-(layer-1.4)*1.5,y=l.y+Math.sin(a)*d*.85-(layer-1)*2.25;
          const radius=(layer===0?2.6:1.0)+r()*(layer===0?3.5:2.6);
          ctx.beginPath();ctx.ellipse(x,y,radius*1.12,radius*.77,a,0,Math.PI*2);ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

function treePortraits() {
  const atlas=shelterbeltAtlas();
  const material=new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide,alphaTest:.34,color:0xd4d7c7});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float treePortrait;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv.x=(treePortrait + vMapUv.x)*.25;');
  };
  material.customProgramCacheKey=()=>'windbreak-portraits';
  const positions:number[]=[],uv:number[]=[],normals:number[]=[],indices:number[]=[];
  for(let card=0;card<3;card++) {
    const angle=card*Math.PI/3,x=Math.cos(angle)*.5,z=Math.sin(angle)*.5,k=card*4;
    positions.push(-x,0,-z,x,0,z,x,1,z,-x,1,-z);uv.push(.012,.003,.988,.003,.988,.996,.012,.996);
    for(let j=0;j<4;j++)normals.push(0,.84,.54);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
  const r=fieldRandom(2367),placements:{x:number;z:number;size:number;kind:number}[]=[];
  // Irregular hedgerows follow the edges of the surrounding fields and frame the yard without a perimeter wall.
  for(let line=0;line<15;line++){
    const angle=line*2.3999,rad=48+(line%4)*18+r()*7,run=17+r()*23;
    for(let j=0;j<20;j++){
      const tangent=(j/19-.5)*run+(r()-.5)*4.5;
      placements.push({x:Math.cos(angle)*rad-Math.sin(angle)*tangent+(r()-.5)*2.2,
        z:Math.sin(angle)*rad+Math.cos(angle)*tangent+(r()-.5)*4.8,size:1.9+r()*5.3,kind:(line+j%3)%4});
    }
  }
  for(let j=0;j<470;j++){
    const a=(j%11)*.5712+(r()-.5)*.35,s=112+r()*62;placements.push({x:Math.cos(a)*s,z:Math.sin(a)*s,size:2.6+r()*4.7,kind:j%4});
  }
  const trees=new T.InstancedMesh(g,material,placements.length),t=new T.Object3D(),tints=new T.Color();
  const portraits=new Float32Array(placements.length);
  placements.forEach((p,i)=>{
    t.position.set(p.x,terrainHeight(p.x,p.z)-.11,p.z);t.rotation.y=r()*Math.PI;
    t.scale.set(p.size*(1.02+r()*.4),p.size,p.size*(1.02+r()*.4));t.updateMatrix();trees.setMatrixAt(i,t.matrix);
    trees.setColorAt(i,tints.setScalar(.77+r()*.30));portraits[i]=p.kind;
  });
  g.setAttribute('treePortrait',new T.InstancedBufferAttribute(portraits,1));
  trees.name='Orchard shelterbelts and distant wooded ridges';return trees;
}

export function ruralHorizon() {
  const group=new T.Group();
  const geometry=new T.PlaneGeometry(540,540,160,160);geometry.rotateX(-Math.PI/2);
  const positions=geometry.attributes.position;
  for(let i=0;i<positions.count;i++) positions.setY(i,terrainHeight(positions.getX(i),positions.getZ(i)));
  geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.98,envMapIntensity:.50});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vAcre;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvAcre=position.xz;');
    shader.fragmentShader=`varying vec2 vAcre;
      float acreHash(vec2 q){vec3 p=fract(q.xyx*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      float acreNoise(vec2 p) {vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(acreHash(cell),acreHash(cell+vec2(1,0)),f.x),mix(acreHash(cell+vec2(0,1)),acreHash(cell+1.),f.x),f.y);}
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=vAcre;vec2 farm=mat2(.956,-.292,.292,.956)*p;
      farm.y+=1.2*sin(farm.x*.073)+.75*sin(farm.x*.029);
      vec2 cell=floor(farm/vec2(24.,17.));float use=acreHash(cell)*4.;
      vec3 pasture=mix(vec3(.113,.169,.067),vec3(.228,.255,.115),acreNoise(p*.17));
      vec3 crop=use<1.?vec3(.22,.235,.095):use<2.?vec3(.284,.237,.119):use<3.?vec3(.116,.176,.069):vec3(.19,.214,.088);
      float row=(use<1.5?farm.x:farm.y)*7.7;
      crop*=.91+.09*cos(row)*(1.-smoothstep(.2,2.,fwidth(row)));
      crop*=.85+.27*acreNoise(p*.29);
      float boundary=min(.5-abs(fract(farm.x/24.)-.5),.5-abs(fract(farm.y/17.)-.5));
      crop=mix(vec3(.090,.131,.065),crop,smoothstep(.005,.035,boundary));
      float yard=max(abs(p.x)-19.,abs(p.y)-15.5);
      diffuseColor.rgb=mix(pasture,crop,smoothstep(4.,22.,yard));
      float track=1.-smoothstep(.20,.88,abs(yard-1.));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.206,.156)*(.80+.36*acreNoise(p*10.)),track*.77);
    `);
  };material.customProgramCacheKey=()=>'rolling-surrounding-fields';
  const land=new T.Mesh(geometry,material);land.name='Rolling farmland and graded service verge';land.receiveShadow=true;group.add(land,treePortraits());
  group.traverse(o=>o.layers.enable(waterReflectionLayer));return group;
}

/** Outdoor radiance for roughness-filtered reflections, with sky, cloud banks, earth and a broken tree line. */
export function outdoorRadiance(sun:T.Vector3,overcast:number,dusk:number) {
  const width=256,height=128,pixels=new Float32Array(width*height*4),horizon=new T.Color(),zenith=new T.Color(),ground=new T.Color(),col=new T.Color();
  horizon.setHex(0xe6e7cd).lerp(new T.Color(0x929f9f),overcast).lerp(new T.Color(0xc7967f),dusk);
  zenith.setHex(0x83aed1).lerp(new T.Color(0xa0adae),overcast).lerp(new T.Color(0x526786),dusk);
  ground.setHex(0x737a51).lerp(new T.Color(0x414a44),dusk*.85);
  const sky=new T.Vector3(),warm=new T.Color(0xffdea1);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const az=((x+.5)/width-.5)*Math.PI*2,el=((y+.5)/height-.5)*Math.PI;
    sky.set(Math.cos(az)*Math.cos(el),Math.sin(el),Math.sin(az)*Math.cos(el));
    const canopy=.019+.012*Math.sin(az*21)+.014*Math.sin(az*47+.8)+.008*Math.sin(az*116+1.1);
    if(sky.y<canopy) col.copy(ground).multiplyScalar(sky.y>-.01?.48:.83+.18*Math.cos(el*4));
    else {
      col.copy(horizon).lerp(zenith,Math.pow(sky.y,.56));
      const cloud=smooth(.15,.86,Math.sin(az*4.3+el*6)*.29+Math.sin(az*9.7-el*8)*.15+.54)*smooth(0,.26,el);
      col.lerp(horizon,cloud*(.36+.34*overcast));
      const glow=Math.pow(Math.max(0,sky.dot(sun)),90)*(1-overcast)*1.3;
      col.r+=warm.r*glow;col.g+=warm.g*glow;col.b+=warm.b*glow;
    }
    const i=(y*width+x)*4; pixels[i]=col.r;pixels[i+1]=col.g;pixels[i+2]=col.b;pixels[i+3]=1;
  }
  const texture=new T.DataTexture(pixels,width,height,T.RGBAFormat,T.FloatType);texture.mapping=T.EquirectangularReflectionMapping;
  texture.colorSpace=T.LinearSRGBColorSpace;texture.needsUpdate=true;return texture;
}
