import * as T from 'three';
import { FieldClimate, plantMotion, waxyMaize } from './field-climate';
import { FieldGeometry, fieldRandom, plantBatch, type PlantInstance } from './field-geometry';
import { riceBed } from './ripple';
import { waterReflectionLayer } from './field-water';

const tau = Math.PI * 2;
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const offset = (p: T.Vector3, angle: number, distance: number, up: number) =>
  p.clone().add(vec(Math.cos(angle) * distance, up, Math.sin(angle) * distance));

function riceHill(seed: number) {
  const geometry = new FieldGeometry(), r = fieldRandom(seed);
  for (let stalk = 0; stalk < 5; stalk++) {
    const angle = stalk * 2.4 + r() * .8;
    const height = .71 + .23 * r(), spread = .055 + .105 * r();
    const foot = offset(vec(), angle, .015 + r() * .025, 0);
    const head = offset(foot, angle, spread, height);
    const stem=Array.from({length:6},(_,j)=>{const t=j/5;return offset(foot,angle,spread*t*t,height*t);});
    geometry.stem(stem, [.0048,.0043,.0038,.0033,.0028,.0024], 0x899b50, 5);
    for (let leaf = 0; leaf < 4; leaf++) {
      const h = .12 + leaf * .155, root = new T.Vector3().lerpVectors(foot, head, h);
      geometry.leaf(root, angle + leaf * 2.35, .15 + r() * .23, .32 + r() * .27, .12 + r() * .22,
        .007 + r() * .004, [0x61793f,0x739049,0x779246,0x8d9b4e][leaf], 9, (r()-.5)*1.75);
    }
    // The rachis leans outward with grain weight. Individual spikelets hang on bent secondary branches.
    const span=.14+r()*.075,weight=.096+r()*.075;
    const rachis=(t:number)=>offset(head,angle,span*t,.052*Math.sin(t*Math.PI)-weight*t*t);
    geometry.stem(Array.from({length:8},(_,j)=>rachis(j/7)),[.0027,.0025,.0023,.0020,.0018,.0015,.0012,.0006],0xaba25a,5);
    for (let branch = 0; branch < 6; branch++) {
      const t = .15 + branch * .144;
      const fork = rachis(t);
      const bearing = angle + (branch % 2 ? 1 : -1) * (.45 + r() * .34);
      const reach = .031 + (1 - t) * .048;
      const bend = offset(fork, bearing, reach * .58, -.026);
      const end = offset(fork, bearing, reach, -.057 - r() * .033);
      geometry.stem([fork,offset(fork,bearing,reach*.34,-.011),bend,end],[.0014,.0012,.001,.00045],0xb7a85d,3);
      for (let grain = 0; grain < 4; grain++) {
        const point = new T.Vector3().lerpVectors(bend, end, grain * .28);
        const hull = offset(point, bearing + (grain % 2 ? .6 : -.6), .007 + r() * .005, -.016 - r() * .005);
        geometry.spindle(point, hull, .0037 + r() * .0009, [0xc2b16c,0xcbbb77,0xb9ad62,0xb8b36c][grain]);
      }
    }
  }
  return geometry.finish();
}

function maizeSpecimen(seed: number, close = true) {
  const g = new FieldGeometry(), drops = new FieldGeometry(), r = fieldRandom(seed);
  const h = 1.91 + r() * .22, foot = vec(), tip = vec((r()-.5)*.12, h, (r()-.5)*.09);
  const stalk = (t: number) => new T.Vector3().lerpVectors(foot, tip, t);
  g.stem([foot, stalk(.35), stalk(.72), tip], [.023, .020, .015, .009], 0x8c9b50, 8);
  for(let k=0;k<(close?7:4);k++){
    const angle=k*2.4+.5,root=stalk(.08+r()*.025),reach=.060+r()*.064;
    g.stem([root,offset(root,angle,reach*.50,-.033),offset(foot,angle,reach,.038),offset(foot,angle,reach*1.04,-.008)],
      [.0053,.0055,.0044,.0023],k%2?0x8d805b:0x837758,5);
  }
  for (let k = 0; k < 9; k++) {
    const t = .13 + .087 * k, heading = k * 2.48 + r() * .4, collar = stalk(t);
    const stemRadius=t<.35?.023-.003*t/.35:t<.72?.020-.005*(t-.35)/.37:.015-.006*(t-.72)/.28;
    g.stem([offset(collar,0,0,-.009),collar,offset(collar,0,0,.021)],[stemRadius+.0006,stemRadius+.0023,stemRadius+.0007],k<3?0x94905e:0x96a35f,8);
    const reach = .53 + .17 * Math.sin(k * .53);
    const end = g.leaf(collar, heading, reach, .44 + k * .038, .29 + r() * .41, .032 + r() * .021,
      [0x83964f,0x728b54,0x587d43,0x768e47][k % 4], close ? 14 : 8, (r() - .5) * 2.45);
    if (k % 2 === 0) {
      drops.spindle(end.clone().add(vec(0,-.008,0)), end.clone().add(vec(0,.001,0)), .0040, 0xe5f0d2, 6);
      drops.spindle(end.clone().add(vec(.002,.0005,0)), end.clone().add(vec(.011,.004,0)), .0028, 0xe5f0d2, 6);
    }
  }
  const earBase = offset(stalk(.53), .50, .027, 0), earTip = offset(earBase, .50, .106, .265);
  const earAxis=earTip.clone().sub(earBase).normalize();
  const side=vec(-Math.sin(.5),0,Math.cos(.5)), radial=side.clone().cross(earAxis).normalize();
  const onEar=(t:number,angle:number,radius:number)=>new T.Vector3().lerpVectors(earBase,earTip,t).addScaledVector(side,Math.cos(angle)*radius).addScaledVector(radial,Math.sin(angle)*radius);
  const sections=[0,.16,.32,.52,.68,.82,.94,1.],widths=[.012,.032,.043,.046,.043,.035,.020,.006];
  g.stem(sections.map(t=>onEar(t,0,0)),widths,0xb89c53,close?13:8);
  if (close) for(let row=0;row<9;row++)for(let k=0;k<10;k++){
    const a=3.89+row*.20,t=.49+k*.044+(row%2)*.009;
    let w=widths[0];for(let j=1;j<sections.length;j++)if(t>=sections[j-1]&&t<sections[j])w=T.MathUtils.lerp(widths[j-1],widths[j],(t-sections[j-1])/(sections[j]-sections[j-1]));
    const color=[0xccaa55,0xd6b762,0xdfbf70,0xd3af58][(k+row)%4],ids:number[]=[];
    // A kernel has a rounded outer face and fits tightly against its neighbours on the cob.
    for(let j=0;j<3;j++)for(let s=0;s<3;s++){
      const side=s-1,up=j-1,edge=Math.abs(side)*Math.abs(up);
      ids.push(g.vertex(onEar(t+up*.021*(1.-edge*.12),a+side*.101*(1.-edge*.13),w+.0006+.0038*(1.-(side*side+up*up)*.38)),
        color,.89+.12*(1.-edge)+up*.025));
    }
    for(let j=0;j<2;j++)for(let s=0;s<2;s++){const n=j*3+s;g.face(ids[n],ids[n+1],ids[n+3]);g.face(ids[n+1],ids[n+4],ids[n+3]);}
  }
  // Three folded husks wrap around the cob. Their free ends bend independently around the silks.
  for(let leaf=0;leaf<3;leaf++){
    const bearing=leaf*tau/3+.22,sectionCount=close?10:6,starts:number[]=[];
    for(let j=0;j<=sectionCount;j++){
      const t=j/sectionCount, center=bearing+.41*t;
      const spread=(.88+.44*Math.sin(Math.PI*t))*(1.-smooth(.62,1.,t));
      const peeled=leaf===2&&close?smooth(.40,.98,t):0;
      const radius=.012+.036*Math.pow(Math.sin(Math.PI*(.03+.89*t)),.7)+.016*t*t+peeled*.078;
      const height=t*1.11-peeled*.87;
      const first=g.vertex(onEar(height,center-spread,radius),leaf===0?0x9caa65:0x879b54,.84,0,t,1);
      starts.push(first);
      g.vertex(onEar(height,center, radius+.004),leaf===0?0xa6ae68:0x8ca35a,1.03,.5,t,1);
      g.vertex(onEar(height,center+spread,radius),leaf===0?0xabb16a:0x8b9a51,.91,1,t,1);
      if(j>0)for(let k=0;k<2;k++){const a=starts[j-1]+k,b=first+k;g.face(a,a+1,b);g.face(a+1,b+1,b);}
    }
  }
  for (let k = 0; k < (close?31:9); k++) {
    const angle = r() * tau, start = offset(earTip, angle, r() * .014, -.008 + r() * .018);
    const dir=.05+r()*.045, crown=.022+r()*.029, hang=.053+r()*.055;
    const line=Array.from({length:close?9:5},(_,j)=>{
      const f=j/(close?8:4);
      return offset(start,angle+Math.sin(f*5.+k)*f*.27,dir*(.15*f+.85*Math.sin(f*1.60)),crown*Math.sin(f*Math.PI)-hang*f*f);
    });
    g.stem(line,line.map((_,j)=>.0012-.00083*j/(line.length-1)),k%3===0?0xd0a467:k%3===1?0xa47748:0xb38c56,3);
  }
  const spike = tip.clone().add(vec(0,.24,0));
  g.stem([tip, spike], [.005,.0016], 0xb9a76a, 4);
  for (let k = 0; k < (close?9:5); k++) {
    const angle = k * 2.4, start = tip.clone().add(vec(0,k * .009 - .025,0));
    const bend = offset(start, angle, .055 + r() * .03, .08);
    const end = offset(start, angle, .12 + r() * .03, .13 + r() * .045);
    g.stem([start,bend,end], [.0035,.0023,.0007], 0xb7a066, 3);
    for (let j = 0; j < 5; j++) {
      const grain = new T.Vector3().lerpVectors(bend, end, j / 5);
      g.spindle(grain, offset(grain, angle + .6, .008, -.021), .0033, 0xc2a568);
    }
  }
  return { body: g.finish(), dew: drops.finish() };
}

function smooth(a:number,b:number,x:number){return T.MathUtils.smoothstep(x,a,b);}

function meadowTuft(seed: number, flower: boolean) {
  const g = new FieldGeometry(), r = fieldRandom(seed);
  for (let k = 0; k < 9; k++) {
    const angle = r() * tau, foot = offset(vec(), angle, .065 * r(), 0);
    g.leaf(foot, angle + r(), .05 + .13 * r(), .12 + .19 * r(), .055 + .09 * r(), .0035 + .0054 * r(),
      [0x566d38,0x71854a,0x899251,0x7a8542,0x8f8144][k % 5], 4);
  }
  if (flower) {
    const head = vec(.043,.21,-.01);
    g.stem([vec(), vec(.024,.12,0), head], [.0026,.0018,.0012], 0x718543, 4);
    for (let k = 0; k < 6; k++) {
      const bearing = k / 6 * tau;
      const twig = offset(head,bearing,.016,-r() * .008), petal = offset(twig,bearing,.008,.005 + r() * .006);
      g.spindle(twig,petal,.0047, k % 2 ? 0xe9ddbc : 0xd9cba4);
      const root = vec(0,.045 + (k % 3) * .015,0);
      g.leaf(root,bearing,.045,.03,.018,.011,0x65804b,4);
    }
  } else {
    for (let k = 0; k < 2; k++) {
      const angle = 2.4 * k + r(), shoulder = offset(vec(),angle,.065,.22 + r() * .09), tip = offset(shoulder,angle,.045,.065);
      g.stem([vec(), shoulder,tip], [.0022,.0016,.001], 0x8e8b49, 3);
      for (let j = 0; j < 5; j++) {
        const fork = new T.Vector3().lerpVectors(shoulder,tip,j / 5);
        g.spindle(fork,offset(fork,angle + (j % 2 ? 1.3 : -1.3),.014,.028),.0030,0xb2a36a);
      }
    }
  }
  return g.finish();
}

function sedge() {
  const g = new FieldGeometry(), r = fieldRandom(900);
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.4;
    g.leaf(offset(vec(),angle,r() * .055,0), angle, .13 + r() * .21, .39 + r() * .25, .12 + r() * .2, .012, 0x667a45, 7);
  }
  for (let i = 0; i < 2; i++) {
    const angle = i * 2.9, shoulder = offset(vec(),angle,.085,.53 + r() * .2), tip = offset(shoulder,angle,.035,.17);
    g.stem([vec(),shoulder,tip], [.0042,.0036,.0024], 0x7d8645);
    g.spindle(shoulder,tip,.0115,0x755435,6);
  }
  return g.finish();
}

interface YardObject { name:string;category:string;bounds:{lo:number[];hi:number[];size:number[]} }
export function createVegetation(climate: FieldClimate, survey:YardObject[], grassSource?:T.MeshStandardMaterial) {
  const r = fieldRandom(4019), group = new T.Group(), meshes: T.InstancedMesh[] = [];
  const createMaterial = (kind: 'crop' | 'grass', veins = false) => {
    const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'grass' ? .76 : .58, side: T.DoubleSide, envMapIntensity: .65 });
    material.onBeforeCompile = shader => { plantMotion(shader, climate, kind, true); if (veins) waxyMaize(shader); };
    material.customProgramCacheKey = () => 'field-botany-' + kind + '-' + veins;
    return material;
  };
  const riceMat = createMaterial('crop',true), grassMat = createMaterial('grass');
  const cropDepth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  cropDepth.onBeforeCompile=shader=>plantMotion(shader,climate,'crop',true);
  cropDepth.customProgramCacheKey=()=>'bending-crop-shadows';
  const dewMat = new T.MeshPhysicalMaterial({ color: 0xcbdcc5, roughness: .045, metalness: .22, clearcoat: 1, transparent: true, opacity: .82, depthWrite: false, envMapIntensity: 1.8 });
  dewMat.onBeforeCompile = shader => plantMotion(shader, climate, 'crop', true);
  const add = (mesh: T.InstancedMesh, tier = 1) => {
    mesh.userData.fullCount=mesh.count;mesh.userData.liteFraction=tier;
    if(mesh.castShadow)mesh.customDepthMaterial=cropDepth;meshes.push(mesh);group.add(mesh);
  };

  const hills: PlantInstance[][] = [[],[],[]];
  // Leave a clear water margin and open channels between drill rows.
  for (let row = 0; row < 5; row++) for (let column = 0; column < 16; column++) {
    hills[(row + column) % 3].push({ x: riceBed.x - 2.56 + column * .337 + (r() - .5) * .084,
      y: riceBed.level - .087, z: riceBed.z - .91 + row * .445 + (r() - .5) * .071, yaw: r() * tau, scale: .84 + r() * .26, tint: .86 + r() * .23 });
  }
  hills.forEach((points,i) => {
    const mesh = plantBatch('Rice · bent culms and pendant grain ' + (i+1), riceHill(401 + 71 * i), riceMat, points,'crop','rice');
    mesh.castShadow = true; add(mesh);
  });
  const standModels=[maizeSpecimen(926,false),maizeSpecimen(1271,false),maizeSpecimen(1778,false)];
  for (let i = 0; i < 3; i++) {
    const maizeMat=createMaterial('crop',true);
    const plants: PlantInstance[] = [];
    for (let k = 0; k < 5; k++) plants.push({ x: -4.62 + (r() - .5) * .11, y: .51, z: [7.2,0,-7.4][i] - 1.57 + k * .76,
      yaw: .24+r()*.69, scale: .85 + .14 * r(), tint: .92 + .11 * r() });
    const region = ['plotA','plotB','plotC'][i], parts = maizeSpecimen(325 + i * 173);
    const stand:PlantInstance[][]=[[],[],[]];
    const treatment=[1.0,1.045,.93][i];
    for(let row=0;row<7;row++)for(let col=0;col<18;col++){
      stand[(row+col)%3].push({x:-14.19+col*.52+(r()-.5)*.10,y:.535,z:[7.2,0,-7.4][i]-2.32+row*.76+(r()-.5)*.088,
        yaw:r()*tau,scale:treatment*(.83+r()*.21),tint:.83+r()*.24});
    }
    standModels.forEach((sample,k)=>{
      const stems=plantBatch('Maize · trial stand '+region+' · '+(k+1),sample.body,maizeMat,stand[k],'crop',region);
      stems.castShadow=true;stems.layers.enable(waterReflectionLayer);add(stems);
    });
    const plant = plantBatch('Maize · veined blades, nodal sheaths, silk and tassel ' + region, parts.body, maizeMat, plants,'crop',region);
    plant.castShadow = true; add(plant);
    add(plantBatch('Maize · pendant dew ' + region, parts.dew, dewMat, plants,'crop',region));
  }
  // The less prominent plants share their three meshes across the plots. Only the end-of-row specimens carry pendant droplets.
  standModels.forEach(model=>model.dew.dispose());
  const lowGrass=new FieldGeometry();
  for(let k=0;k<7;k++){
    const a=r()*tau,blade=offset(vec(),a,r()*.051,0);
    lowGrass.leaf(blade,a+r()*.8,.035+r()*.1,.089+r()*.095,.022+r()*.056,.004+r()*.0034,[0x5c793d,0x87974c,0x6c8540][k%3],3);
  }
  const grassMaterial=createMaterial('grass');
  if(grassSource){
    grassMaterial.map=grassSource.map;grassMaterial.normalMap=grassSource.normalMap;grassMaterial.normalScale.setScalar(.08);
    grassMaterial.roughnessMap=grassSource.roughnessMap;grassMaterial.metalnessMap=grassSource.metalnessMap;grassMaterial.aoMap=grassSource.aoMap;
    grassMaterial.onBeforeCompile=shader=>{
      plantMotion(shader,climate,'grass',true);
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#ifdef USE_MAP\nvec3 lawnFiber=texture2D(map,vMapUv*.3+.32).rgb;diffuseColor.rgb*=.88+.28*clamp(dot(lawnFiber,vec3(.31,.53,.16))*3.5,0.,1.);\n#endif');
    };
    grassMaterial.customProgramCacheKey=()=>'living-fescue';
  }
  const floorBlocks=survey.filter(o=>!['ground','tree','shrub','plant'].includes(o.category)&&o.bounds.size[0]>.40&&o.bounds.size[2]>.40&&o.bounds.lo[1]<.29&&o.bounds.hi[1]>0);
  const lawn:PlantInstance[][]=Array.from({length:6},()=>[]);
  for(let j=0;j<9900;j++){
    const x=(r()-.5)*37.8,z=(r()-.5)*30.8;
    if(x> -9.66&&x< -3.45&&z>10.43&&z<13.43)continue;
    if(floorBlocks.some(o=>x>o.bounds.lo[0]-.06&&x<o.bounds.hi[0]+.06&&z>o.bounds.lo[2]-.06&&z<o.bounds.hi[2]+.06))continue;
    const y=z>12.95||z< -12.75?.125:.001;
    const patch=Math.min(2,Math.floor((x+19)/12.67))+(z>0?3:0);
    lawn[patch].push({x,y,z,yaw:r()*tau,scale:.58+r()*.82,tint:.76+r()*.42});
  }
  const blades=lowGrass.finish();
  lawn.forEach((patch,i)=>add(plantBatch('Turf · individually curved verge '+(i+1),blades,grassMaterial,patch,'base','site'),.48));
  const clearMargins: PlantInstance[][] = [[],[],[]];
  for (let i = 0; i < 990; i++) {
    // Sample verges in sets so that the adaptive prefix keeps plants on every walking route.
    let x: number, z: number, y = .006;
    switch (i % 6) {
      case 0: x = -18.2 + r() * 36.4; z = 13.7 + r() * 1.65; y = .124; break;
      case 1: x = (r() < .5 ? 1 : -1) * (4.8 + r() * 13.2); z = -15.29 + r() * 2.42; y = .123; break;
      case 2: x = -14.85 - r() * 2.05; z = -10.6 + r() * 21.7; break;
      case 3: x = 2.0 + r() * 3.4; z = 5.45 + r() * 4.8; break;
      case 4: x = -3.95 + r() * 2.18; z = [-5.9,1.64,9.3][i % 5 % 3] + (r() - .5) * 1.18; break;
      default: x = 13.98 + r() * 1.88; z = 2.0 + r() * 5.1;
    }
    clearMargins[i % 7 % 3].push({ x,y,z, yaw: r() * tau, scale: .54 + r() * .84, tint: .79 + .32 * r() });
  }
  clearMargins.forEach((points,i) => add(plantBatch(['Meadow · bent fescue','Meadow · white clover','Meadow · oatgrass'][i], meadowTuft(900 + i * 3, i === 1), grassMat, points,'base','site'),.54));
  const marsh: PlantInstance[] = [];
  for (let i = 0; i < 78; i++) marsh.push({x: 16.35 + r() * 1.10, y:.21,z:-11.45 + r()*22.9,scale:.62+r()*.64,yaw:r()*tau,tint:.84+r()*.22});
  add(plantBatch('Bioswale · reedmace and sedge margins', sedge(), grassMat, marsh,'crop','site'), .7);

  let lastDay = -1, lite = false;
  return {
    group, meshes,dispose(){cropDepth.dispose();},
    update(day: number, factor: number, lowDetail: boolean) {
      if (day !== lastDay) {
        lastDay = day;
        for (const mesh of meshes) if (mesh.userData.layer === 'crop' && mesh.userData.region !== 'site') {
          const base = mesh.userData.region === 'rice' ? riceBed.level - .087 : .51;
          mesh.scale.y = factor; mesh.position.y = base * (1 - factor);
        }
      }
      if (lite !== lowDetail) {
        lite = lowDetail;
        for (const mesh of meshes) mesh.count = Math.ceil(mesh.userData.fullCount * (lite ? mesh.userData.liteFraction : 1));
      }
      dewMat.opacity = climate.uniforms.uGardenWet.value * .83;
    }
  };
}
