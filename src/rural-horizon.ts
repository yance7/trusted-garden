import * as T from 'three';
import { waterReflectionLayer } from './field-water';
import { windbreak } from './windbreak';

const smooth=(a:number,b:number,x:number)=>T.MathUtils.smoothstep(x,a,b);

function terrainHeight(x:number,z:number) {
  const r=Math.hypot(x,z),foot=Math.max(Math.abs(x)-19,Math.abs(z)-15.5);
  const hills = .48+.23*Math.sin(x*.034+z*.009)+.16*Math.sin(z*.052-x*.018+1.7)+.08*Math.sin(x*.085+z*.063);
  const ridge = 2.1+4.3*Math.sin(x*.019-z*.015+.7)+6.9*hills;
  return -.08 + smooth(2,30,foot)*(hills-.45)*2.2 + smooth(43,146,r)*hills*7.7 + smooth(106,223,r)*ridge;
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
      farm.y+=2.8*sin(farm.x*.039)+1.65*sin(farm.x*.097+farm.y*.022);
      float strip=floor(farm.y/24.);
      farm.x+=31.*acreHash(vec2(strip,4.));
      vec2 grid=farm/vec2(42.,24.), cell=floor(grid);float use=acreHash(cell)*4.;
      float soil=acreNoise(p*.17)*.43+acreNoise(p*.033)*.57;
      vec3 pasture=mix(vec3(.077,.108,.043),vec3(.193,.212,.092),soil);
      vec3 crop=use<1.?vec3(.159,.174,.071):use<2.?vec3(.208,.171,.087):use<3.?vec3(.106,.152,.066):vec3(.169,.184,.084);
      float row=(use<1.5?farm.x:farm.y)*6.3+soil*3.1;
      crop*=.95+.05*cos(row)*(1.-smoothstep(.35,2.7,fwidth(row)));
      crop*=.72+.38*soil+.15*acreNoise(p*.67);
      vec2 edge=(.5-abs(fract(grid)-.5))*vec2(42.,24.);
      float boundary=min(edge.x,edge.y);
      vec3 bank=mix(vec3(.073,.101,.048),vec3(.164,.158,.091),soil);
      crop=mix(bank,crop,smoothstep(.19,.94,boundary+soil*.31));
      float lane=abs(farm.y-36.-5.7*sin((farm.x-31.*acreHash(vec2(strip,4.)))*.031));
      crop=mix(crop,vec3(.214,.186,.127)*(.76+.41*soil),1.-smoothstep(.36,1.04,lane));
      float yard=max(abs(p.x)-19.,abs(p.y)-15.5);
      diffuseColor.rgb=mix(pasture,crop,smoothstep(4.,22.,yard));
      float track=1.-smoothstep(.20,.88,abs(yard-1.));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.23,.206,.156)*(.80+.36*acreNoise(p*10.)),track*.77);
    `);
  };material.customProgramCacheKey=()=>'valley-field-margins';
  const land=new T.Mesh(geometry,material);land.name='Rolling farmland and graded service verge';land.receiveShadow=true;
  const light={value:new T.Vector4(-.6,.3,-.5,.85)};
  group.add(land,...windbreak(terrainHeight,light));
  group.traverse(o=>o.layers.enable(waterReflectionLayer));
  return {group, setLight(sun:T.Vector3, cloud:number, dusk:number) {
    light.value.set(sun.x,sun.y,sun.z,(1.-dusk*.89)*(1.-cloud*.22));
  }};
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
