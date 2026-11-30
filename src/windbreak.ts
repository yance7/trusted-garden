import * as T from 'three';
import { fieldRandom } from './field-geometry';

export const canopyLayer = 12;
type Tree = { x: number; z: number; height: number; width: number; kind: number; flip: boolean; tint: number };

function fallbackAtlas() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const ctx = c.getContext('2d')!, random = fieldRandom(923);
  for (let k = 0; k < 8; k++) {
    const x = (k % 4) * 64 + 32, y = Math.floor(k / 4) * 80;
    ctx.fillStyle = '#67644d'; ctx.fillRect(x-1, y+32, 2, 46);
    for (let j = 0; j < 32; j++) {
      const a = j*2.39996, d = Math.sqrt(j/32);
      ctx.fillStyle = j%3 ? '#52684b' : '#697b54';
      ctx.beginPath(); ctx.ellipse(x+Math.cos(a)*d*(k===2?8:19),y+32+Math.sin(a)*d*21,4+random()*3,5+random()*5,0,0,2*Math.PI);ctx.fill();
    }
  }
  const texture = new T.CanvasTexture(c); texture.colorSpace = T.SRGBColorSpace; return texture;
}

function treeLocations() {
  const random = fieldRandom(2367), trees: Tree[] = [];
  function tree(x: number, z: number, height: number, kind: number) {
    trees.push({x,z,height,width:height*(.85+random()*.22),kind,flip:random()<.5,tint:.84+random()*.23});
  }
  // Leave several open sightlines across meadows. Each field margin has a dominant species,
  // occasional young trees, and gaps where the farm lanes pass through it.
  for (let i=0;i<15;i++) {
    const a = i*2.39996, radius = 37+(i%4)*16+random()*12, length = 27+random()*26;
    const count = 8+Math.floor(random()*7), dominant = [0,2,1,6,3,5,4][i%7];
    for (let j=0;j<count;j++) {
      if ((j+i)%9===3) continue;
      const along = (j/(count-1)-.5)*length + (random()-.5)*1.8;
      const across = radius + Math.sin(along*.075+i)*2.1 + (random()-.5)*3.4;
      const kind = random()<.72 ? dominant : Math.floor(random()*8);
      const height = (2.7+random()*3.6)*(kind===2?1.32:1)*(j%6===1?.72:1);
      tree(Math.cos(a)*across-Math.sin(a)*along, Math.sin(a)*across+Math.cos(a)*along, height, kind);
    }
  }
  // Small woods occupy the sides of the valley, leaving breaks across the saddle.
  for (let stand=0;stand<34;stand++) {
    const a=stand*2.39996+(random()-.5)*.16, distance=92+random()*103;
    const cx=Math.cos(a)*distance, cz=Math.sin(a)*distance, spread=9+random()*19;
    const kind=[5,6,0,4,2,1][stand%6];
    for (let j=0;j<20;j++) {
      const t=random()*Math.PI*2, d=Math.sqrt(random())*spread;
      tree(cx+Math.cos(t)*d*1.55,cz+Math.sin(t)*d,3.2+random()*5.5,random()<.78?kind:Math.floor(random()*8));
    }
  }
  return trees;
}

export function windbreak(heightAt: (x: number,z: number)=>number, sun: T.IUniform<T.Vector4>) {
  const geometry = new T.PlaneGeometry(1,1).translate(0,.5,0);
  const atlas = fallbackAtlas();
  const material = new T.MeshBasicMaterial({map:atlas, alphaTest:.36, side:T.DoubleSide});
  new T.TextureLoader().load(new URL('field-guide/windbreak-canopies.webp',document.baseURI).href, texture => {
    texture.colorSpace=T.SRGBColorSpace; material.map=texture; atlas.dispose();
  }, undefined, () => { /* The embedded shelterbelt remains visible. */ });
  material.onBeforeCompile = shader => {
    shader.uniforms.uCanopySun=sun;
    shader.vertexShader = `attribute vec2 treePortrait; uniform vec4 uCanopySun; varying vec3 vCrownLight;\n` + shader.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = vec2((mod(treePortrait.x,4.) + mix(.006,.994,treePortrait.y>.5 ? 1.-uv.x : uv.x))*.25,
          (1.-floor(treePortrait.x*.25)+mix(.004,.996,uv.y))*.5);`)
      .replace('#include <project_vertex>', `
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz;
        vec2 towardEye = normalize(cameraPosition.xz-root.xz);
        vec3 side = vec3(towardEye.y,0.,-towardEye.x);
        vec3 crown = root + side * position.x * length(instanceMatrix[0].xyz);
        crown.y += position.y * length(instanceMatrix[1].xyz);
        vec4 mvPosition = viewMatrix * vec4(crown,1.);
        gl_Position = projectionMatrix * mvPosition;
        float aspect = .5+.5*dot(towardEye,uCanopySun.xz);
        float rim = dot(side,uCanopySun.xyz)*position.x*.27;
        vCrownLight = mix(vec3(.60,.72,.87), vec3(1.03,1.04,.91), uCanopySun.w)
          * (.30 + .70*uCanopySun.w) * (.80 + .24*aspect + rim) * (.94 + .11 * position.y);`);
    shader.fragmentShader = 'varying vec3 vCrownLight;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCrownLight;');
  };
  material.customProgramCacheKey=()=>'windbreak-axial-crowns';
  const placements=treeLocations(), mesh=new T.InstancedMesh(geometry,material,placements.length);
  const transform=new T.Object3D(), tint=new T.Color(), ids=new Float32Array(placements.length*2);
  placements.forEach((p,i)=>{
    transform.position.set(p.x,heightAt(p.x,p.z)-.055,p.z);transform.scale.set(p.width,p.height,p.width);transform.updateMatrix();
    mesh.setMatrixAt(i,transform.matrix);mesh.setColorAt(i,tint.setScalar(p.tint));ids[i*2]=p.kind;ids[i*2+1]=Number(p.flip);
  });
  geometry.setAttribute('treePortrait',new T.InstancedBufferAttribute(ids,2));mesh.layers.set(canopyLayer);
  mesh.name='Alder, willow and poplar shelterbelts';

  const contactGeometry = new T.BufferGeometry(), positions:number[]=[], uvs:number[]=[], indices:number[]=[];
  for (const p of placements) {
    if (Math.hypot(p.x,p.z)>105) continue;
    const radius = p.width*(p.kind===2?.26:.39), first=positions.length/3;
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      const x=p.x+(u-.5)*radius*2.6, z=p.z+(v-.5)*radius*2.1;
      positions.push(x,heightAt(x,z)+.047,z);uvs.push(u,v);
    }
    indices.push(first,first+2,first+1,first,first+3,first+2);
  }
  contactGeometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));contactGeometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));contactGeometry.setIndex(indices);
  const contactMaterial=new T.MeshBasicMaterial({color:0x333d2c,opacity:.28,transparent:true,depthWrite:false});
  contactMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 vRoot;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRoot=uv*2.-1.;');
    shader.fragmentShader='varying vec2 vRoot;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=1.-smoothstep(.04,1.,dot(vRoot,vRoot));');
  };
  const contact=new T.Mesh(contactGeometry,contactMaterial);contact.layers.set(canopyLayer);contact.name='Soft occlusion beneath the field margins';
  return [mesh,contact] as const;
}
