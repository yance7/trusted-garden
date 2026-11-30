import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FieldClimate } from './field-climate';
import { lampAt } from './ripple';
import { waterReflectionLayer } from './field-water';
import { doorOpening } from './walk-survey';
export { openDoorCollisions } from './walk-survey';

interface SurveyItem { name: string; bounds: { center: number[] } }

/** Edit selected vertices in site coordinates, preserving the GLB's normalized integer coordinates. */
function moveSurveyVertices(mesh: T.Mesh, move: (p: T.Vector3) => boolean) {
  mesh.updateMatrix();
  const inverse = mesh.matrix.clone().invert(), attribute = mesh.geometry.attributes.position, p = new T.Vector3();
  let changed = false;
  for (let i=0;i<attribute.count;i++) {
    p.fromBufferAttribute(attribute,i).applyMatrix4(mesh.matrix);
    if (!move(p)) continue;
    p.applyMatrix4(inverse); attribute.setXYZ(i,p.x,p.y,p.z); changed=true;
  }
  if (changed) {
    attribute.needsUpdate=true;
    mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox();
  }
}

export function openFarmDoors(mesh: T.Mesh, materialName: string, region: string) {
  if (region==='aqua' && materialName==='source-66-glass') mesh.position.x += doorOpening;
  if (region==='aqua' && materialName==='source-64-solid') {
    moveSurveyVertices(mesh,p=>{
      if (p.x<10.54 || p.x>10.62 || p.y<1.34 || p.y>1.81 || p.z< -10.49 || p.z> -10.405) return false;
      p.x+=doorOpening; return true;
    });
  }
  if (region==='control' && materialName==='source-31-glass') {
    moveSurveyVertices(mesh,p=>{
      if (p.x<6.00 || p.z> -12.68) return false;
      p.z+=doorOpening; return true;
    });
  }
  if (region==='aqua' && materialName==='source-17-solid') {
    // Narrow the floating rafts to expose the circulation channels alongside the planting holes.
    moveSurveyVertices(mesh,p=>{
      if (p.x<7.80 || p.x>13.10 || p.y<1.129 || p.y>1.192) return false;
      const row=Math.round((p.z+8.65)/1.75), center=-8.65+row*1.75;
      if (row<0 || row>2 || Math.abs(p.z-center)>.48) return false;
      p.z=center+(p.z-center)*.64;return true;
    });
  }
}

export function farmGlazing(climate: FieldClimate, architectural: boolean) {
  const mat = new T.MeshPhysicalMaterial({
    color: architectural?0xb9d1c5:0x546f70, roughness: architectural?.12:.15,
    metalness: architectural?.14:.28, ior:1.50, clearcoat:.78, clearcoatRoughness:.09,
    envMapIntensity:architectural?1.26:1.05, transparent:true,opacity:architectural?.20:.60,depthWrite:false,side:T.DoubleSide
  });
  mat.forceSinglePass=true;
  if (architectural) {
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uGlassWet=climate.uniforms.uGardenWet;
      shader.vertexShader='varying vec3 vPanePosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPanePosition=(modelMatrix*vec4(transformed,1.)).xyz;');
      shader.fragmentShader=`varying vec3 vPanePosition; uniform float uGlassWet;
        float glassHash(vec2 p){ vec3 h=fract(p.xyx*.1031);h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z); }
      `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec2 pane=vec2(vPanePosition.x+vPanePosition.z*.836, vPanePosition.y+vPanePosition.z*.32);
        vec2 cell=floor(pane*vec2(59.,32.)); vec2 f=fract(pane*vec2(59.,32.))-.5;
        f-=vec2(glassHash(cell)-.5,glassHash(cell+7.)-.5)*.53;
        float bead=(1.-smoothstep(.045,.16,length(f*vec2(1.,1.15))))*step(.76,glassHash(cell-13.));
        float resolved=1.-smoothstep(.004,.024,max(fwidth(pane.x),fwidth(pane.y)));
        bead*=resolved*uGlassWet;
        roughnessFactor+=bead*.19;
      `).replace('#include <opaque_fragment>',`
        float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.2);
        diffuseColor.a=clamp(.095+.42*fresnel+bead*.29,.085,.76);
        outgoingLight+=vec3(.16,.19,.18)*bead;
        #include <opaque_fragment>
      `);
    };
    mat.customProgramCacheKey=()=>'wet-horticultural-glass';
  }
  return mat;
}

export function createBuildingDetails(climate: FieldClimate, items: SurveyItem[]) {
  const group=new T.Group(), meshes:T.Mesh[]=[];
  function add(mesh:T.Mesh,name:string,region:string) {
    mesh.name=name; Object.assign(mesh.userData,{layer:'base',region,kind:'solid',category:'architecture'}); meshes.push(mesh);group.add(mesh);
    return mesh;
  }
  const panes = new FieldPaneGeometry();
  const roof=add(new T.Mesh(panes.geometry,farmGlazing(climate,true)),'Greenhouse · pitched horticultural glazing','aqua');roof.renderOrder=4;
  const fixtures = items.filter(o=>/^PathLightGlow_/.test(o.name)).map(o=>new T.Vector3().fromArray(o.bounds.center));
  const spots = fixtures.map(p=>({ x:p.x,y:p.z < -9.8?.194:.178,z:p.z,w:.86,d:1.04 }));
  for(const x of [7.43,10.51,13.58]) {fixtures.push(vector(x,.74,7.82));spots.push({x,y:.435,z:8.05,w:1.32,d:1.48});}
  fixtures.push(vector(6.80,3.48,-6.92),vector(12.95,3.48,-6.92),vector(4.70,2.78,-10.82));
  const lamp = new T.MeshStandardMaterial({color:0xe4d4af,roughness:.31,metalness:.08,emissive:0xffb465,emissiveIntensity:0});
  const glow = new T.InstancedMesh(new T.SphereGeometry(1,10,6),lamp,fixtures.length);
  const tmp = new T.Object3D();
  fixtures.forEach((p,i)=>{
    tmp.position.copy(p);
    if (p.y>2) tmp.scale.set(.40,.026,.055);
    else if (p.y>.60) tmp.scale.set(.053,.028,.022);
    else tmp.scale.set(.0555,.056,.0555);
    tmp.updateMatrix();glow.setMatrixAt(i,tmp.matrix);
  });
  add(glow,'Lanterns · walkway, deck and growing house','site').layers.enable(waterReflectionLayer);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const c=canvas.getContext('2d')!, gradient=c.createRadialGradient(48,48,1,48,48,48);
  gradient.addColorStop(0,'rgba(255,207,143,.77)');gradient.addColorStop(.25,'rgba(252,182,100,.45)');gradient.addColorStop(.66,'rgba(242,155,76,.14)');gradient.addColorStop(1,'rgba(185,127,68,0)');
  c.fillStyle=gradient;c.fillRect(0,0,96,96);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const poolMaterial=new T.MeshBasicMaterial({map:texture,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const lightPool=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),poolMaterial,spots.length);
  spots.forEach((s,i)=>{tmp.position.set(s.x,s.y+.002,s.z);tmp.scale.set(s.w,1,s.d);tmp.updateMatrix();lightPool.setMatrixAt(i,tmp.matrix);});
  add(lightPool,'Lanterns · amber light on walking surfaces','site').renderOrder=2;
  const lights=[new T.PointLight(0xffc388,0,8,2),new T.PointLight(0xffcc96,0,7,2)];
  lights[0].position.set(10,3.05,-6.92);lights[1].position.set(4.50,2.52,-10.80);
  lights.forEach(l=>{l.layers.enable(waterReflectionLayer);group.add(l);});
  function vector(x:number,y:number,z:number){return new T.Vector3(x,y,z);}
  return {group,meshes,update(time:number,visible:boolean) {
    const power=lampAt(time);lamp.emissiveIntensity=power*4.0;poolMaterial.opacity=power*.73;
    lightPool.visible=visible&&power>.007;
    lights.forEach((l,i)=>{l.intensity=power*(i===0?23:13);l.visible=visible&&power>.008;});
  }};
}

/** The imported roof gives us the exact measuring lines for both eaves and the ridge. */
class FieldPaneGeometry {
  geometry:T.BufferGeometry;
  constructor() {
    const panes:T.BufferGeometry[]=[];
    for (const side of [-1,1]) for(let bay=0;bay<5;bay++) {
      const left=4.79+bay*2.1+.025,right=4.79+(bay+1)*2.1-.045;
      const outer=-6.90+side*3.46,inner=-6.90+side*.035;
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute([left,3.75,outer,right,3.75,outer,right,4.635,inner,left,4.635,inner],3));
      g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
      g.setIndex(side===1?[0,1,2,0,2,3]:[2,1,0,3,2,0]);g.computeVertexNormals();panes.push(g);
    }
    this.geometry=mergeGeometries(panes);panes.forEach(p=>p.dispose());
  }
}
