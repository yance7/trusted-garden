import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { waterReflectionLayer } from './field-water';
import { feeder, pelletFlight } from './feeding';
import { getLocale } from './locale';

type Point = [number,number,number];
type Coat = 'graphite' | 'steel' | 'paint' | 'teal' | 'amber' | 'rubber';
const vec = (p: Point) => new T.Vector3(...p);
const up = new T.Vector3(0,1,0);
function materials() {
  const surface=(color:number,metalness:number,roughness:number)=>new T.MeshStandardMaterial({color,metalness,roughness});
  return { graphite:surface(0x384746,.55,.43), steel:surface(0xaab8b3,.75,.33), paint:surface(0xd1d5c3,.46,.38),
    teal:surface(0x377773,.48,.42), amber:surface(0xc78a43,.35,.45), rubber:surface(0x242c2a,.09,.82) };
}

// Every fixed piece in a layer shares one draw per finish, including the small fasteners.
class Parts {
  private shapes=new Map<Coat,T.BufferGeometry[]>();
  constructor(private finishes:ReturnType<typeof materials>) {}
  add(coat:Coat,geometry:T.BufferGeometry,center:Point) {
    geometry.translate(...center);
    const g=geometry.index ? geometry.toNonIndexed() : geometry;
    if(g!==geometry)geometry.dispose();
    if(!this.shapes.has(coat))this.shapes.set(coat,[]);
    this.shapes.get(coat)!.push(g);
  }
  box(coat:Coat,c:Point,s:Point,r=0) {
    this.add(coat,r?new RoundedBoxGeometry(...s,1,r):new T.BoxGeometry(...s),c);
  }
  cylinder(coat:Coat,a:Point,b:Point,r:number,rTop=r,sides=16) {
    const axis=vec(b).sub(vec(a)),g=new T.CylinderGeometry(rTop,r,axis.length(),sides);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
    this.add(coat,g,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]);
  }
  pipe(coat:Coat,path:Point[],radius:number) {
    const curve=new T.CatmullRomCurve3(path.map(vec),false,'centripetal');
    this.add(coat,new T.TubeGeometry(curve,path.length*5,radius,9,false),[0,0,0]);
  }
  finish(group:T.Group,layer:string,region:string,name:string) {
    const meshes:T.Mesh[]=[];
    for(const [coat,parts] of this.shapes){
      const g=mergeGeometries(parts)!;parts.forEach(p=>p.dispose());
      const mesh=new T.Mesh(g,this.finishes[coat]);mesh.name=`${name} · ${coat}`;
      mesh.userData={layer,region,kind:'solid',category:'equipment'};
      mesh.castShadow=true;mesh.receiveShadow=true;mesh.layers.enable(waterReflectionLayer);group.add(mesh);meshes.push(mesh);
    }
    return meshes;
  }
}

function serviceStation(p:Parts,x:number,z:number,surface:number,size:number,kind:Coat) {
  const y=surface-.004; // The sealed lid is two millimetres proud of the paving.
  p.box('graphite',[x,y-.028,z],[size,.058,size],.012);
  p.box('steel',[x,y+.0005,z],[size-.028,.012,size-.028],.009);
  p.box(kind,[x-size*.32,y+.007,z],[.019,.003,size*.54]);
  for(const dx of [-1,1])for(const dz of [-1,1])p.cylinder('graphite',[x+dx*size*.37,y+.006,z+dz*size*.37],[x+dx*size*.37,y+.010,z+dz*size*.37],.010,.010,6);
  for(const i of [-1,0,1])p.box('graphite',[x+size*.06,y+.007,z+i*.024],[size*.23,.002,.006]);
}

function routes(network:Parts,water:Parts) {
  // Mains pass below grade. Only service access and the slim kerb cap are above the pavement.
  for(let i=0;i<16;i++){
    const z=-8.80+i*1.16;
    network.box('graphite',[1.55,.223,z],[.124,.010,1.151]);
    network.box('steel',[1.55,.230,z],[.100,.007,1.141]);
  }
  for(const z of [-7.4,-6.8,0,4.8,7.2])serviceStation(network,1.15,z,.17,.35,'teal');
  for(const z of [-7.4,0,7.2]){
    serviceStation(network,-2.56,z+.42,.155,.27,'teal');
    // A riser ends at the soil-side header, clear of the crosswalk.
    serviceStation(water,-3.82,z-.47,.155,.28,'amber');
    water.pipe('teal',[[-4.015,.08,z-.44],[-4.015,.34,z-.44],[-4.05,.432,z-.44],[-4.28,.443,z-.44]],.033);
    water.cylinder('steel',[-4.018,.24,z-.44],[-4.018,.27,z-.44],.043);
    water.cylinder('amber',[-4.14,.443,z-.44],[-4.17,.443,z-.44],.041);
  }
  serviceStation(network,3.72,4.62,.19,.29,'teal');serviceStation(network,3.78,-6.88,.19,.29,'teal');
  serviceStation(water,6.73,-8.25,.29,.34,'amber');
  water.pipe('teal',[[6.64,.12,-8.80],[6.64,.52,-8.80],[6.66,.61,-8.80],[6.77,.61,-8.80]],.046);
  water.cylinder('steel',[6.64,.36,-8.8],[6.64,.39,-8.8],.055);
  // Buried external supply and return reappear only at the pond wall and filter bank.
  // Inside the greenhouse the header follows a supported wall instead of crossing the aisle.
  serviceStation(water,13.22,-3.46,.28,.34,'teal');
  water.pipe('teal',[[13.25,.55,-4.70],[13.30,.55,-4.52],[13.30,.49,-4.42],[13.30,.22,-4.42]],.065);
  water.pipe('teal',[[5.57,.22,-9.28],[5.57,.62,-9.28],[5.65,.72,-9.28],[6.04,.72,-9.28]],.067);
  water.cylinder('teal',[6.04,.72,-9.28],[13.94,.72,-9.28],.067,.067,24);
  for(const x of [6.2,7.7,9.2,10.7,12.2,13.7]){
    water.box('graphite',[x,.58,-9.28],[.086,.25,.084],.008);
    water.box('steel',[x,.465,-9.28],[.16,.034,.14],.006);
    water.cylinder('steel',[x-.022,.72,-9.28],[x+.022,.72,-9.28],.079);
  }
  water.pipe('teal',[[13.94,.72,-9.28],[14.10,.72,-9.28],[14.18,.72,-9.19],[14.18,.72,-8.93]],.067);
  water.cylinder('teal',[14.18,.72,-8.93],[14.18,.72,-4.15],.067,.067,24);
  for(const z of [-8.66,-6.91,-5.2]){
    water.box('graphite',[14.18,.51,z],[.084,.35,.084],.006);
    water.cylinder('steel',[14.18,.72,z-.025],[14.18,.72,z+.025],.079);
  }
  water.pipe('teal',[[14.18,.72,-4.15],[14.18,.72,-3.96],[14.09,.72,-3.88],[13.80,.72,-3.88]],.067);
  water.cylinder('teal',[13.8,.72,-3.88],[12.79,.72,-3.88],.067);
  water.pipe('teal',[[12.79,.72,-3.88],[12.68,.70,-3.88],[12.64,.60,-3.88],[12.64,.22,-3.88]],.067);
  for(const [x,z] of [[12.06,2.72],[11.92,2.61]]){
    const dx=9.5-x,dz=5.1-z,l=Math.hypot(dx,dz),nx=dx/l,nz=dz/l;
    water.pipe('teal',[[x,.07,z],[x,.72,z],[x+nx*.04,.83,z+nz*.04],[x+nx*.33,.84,z+nz*.33]],.054);
    water.cylinder('steel',[x+nx*.12,.84,z+nz*.12],[x+nx*.165,.84,z+nz*.165],.077);
  }
  // Flat access plates in the control pavilion and a fixed service raceway above the racks.
  for(let i=0;i<6;i++)network.box('graphite',[.99+i*.59,.445,-10.05],[.578,.014,.124],.005);
  for(const x of [1.6,3,4.4]){
    network.box('graphite',[x,3.04,-10.02],[.13,.11,.24],.01);
    network.pipe('graphite',[[x,3.07,-10],[x,3.07,-9.83],[x,3.02,-9.76],[x,2.62,-9.76]],.036);
    network.cylinder('steel',[x,2.73,-9.76],[x,2.76,-9.76],.047);
  }
  for(const [x,y,z,l] of [[3,3.09,-10,4.7],[9.9,3.05,-4.0,8.9]]){
    network.box('graphite',[x,y,z],[l,.093,.136],.012);network.box('steel',[x,y+.046,z],[l-.012,.014,.14],.005);
    for(let t=-l/2+.26;t<l/2;t+=.92){network.box('graphite',[x+t,y+.014,z],[.030,.109,.150]);}
  }
  // The underwater rover has a restrained, flexible tether. Its extra length is on the reel.
  network.cylinder('graphite',[12.70,.91,6.19],[12.70,1.02,6.19],.14);
  network.cylinder('steel',[12.70,.89,6.19],[12.70,.918,6.19],.18);
  network.cylinder('steel',[12.70,1.018,6.19],[12.70,1.044,6.19],.18);
  network.pipe('rubber',[[12.68,.96,6.18],[12.56,1.17,6.12],[12.37,1.40,5.99],[12.19,1.33,5.70],[11.89,.77,5.42],[11.40,.55,4.69],[10.56,.72,3.60]],.014);
}

function feederCase(p:Parts) {
  const {x,z}=feeder;
  p.box('graphite',[x,.44,z],[.66,.15,.64],.037);
  for(const dx of [-.23,.23])for(const dz of [-.21,.21])p.cylinder('steel',[x+dx,.512,z+dz],[x+dx,.535,z+dz],.026,.026,6);
  p.box('graphite',[x,1.04,z],[.30,1.10,.31],.045);p.box('teal',[x+.02,1.11,z+.159],[.17,.80,.024],.009);
  p.box('paint',[x,1.57,z],[.52,.35,.48],.049);
  p.cylinder('steel',[x,1.65,z],[x,1.86,z],.11,.23);
  p.cylinder('paint',[x,1.82,z],[x,2.36,z],.20,.446,48);
  p.cylinder('paint',[x,2.35,z],[x,2.78,z],.446,.446,48);
  p.cylinder('rubber',[x,2.77,z],[x,2.80,z],.45,.45,48);
  p.cylinder('steel',[x,2.8,z],[x,2.86,z],.477,.468,48);
  p.cylinder('paint',[x,2.86,z],[x,2.92,z],.461,.34,48);
  p.box('graphite',[x,2.955,z],[.17,.055,.044],.017);
  for(const h of [2.33,2.74])p.cylinder('steel',[x,h,z],[x,h+.021,z],.451,.451,48);
  for(const dx of [-.27,.27]){p.box('graphite',[x+dx,2.771,z+.336],[.054,.097,.031],.008);p.box('steel',[x+dx,2.79,z+.359],[.027,.057,.010]);}
  p.box('graphite',[x,2.50,z+.446],[.106,.29,.022],.013);
  p.box('teal',[x,2.465,z+.459],[.062,.18,.012],.007);
  for(let i=0;i<5;i++)p.box('steel',[x+.062,2.39+i*.053,z+.442],[i%2?.022:.030,.007,.008]);
  p.box('graphite',[x,1.59,z+.25],[.34,.22,.038],.018);
  p.box('teal',[x,1.59,z+.272],[.284,.158,.012],.008);
  for(let j=0;j<5;j++)p.box('graphite',[x+.263,1.50+j*.03,z],[.008,.011,.15]);
  // A covered metering auger feeds a separate stainless outlet above the water.
  p.cylinder('graphite',[x-.20,1.62,z],[x-.62,1.62,z-.11],.11,.095,24);
  p.cylinder('steel',[x-.59,1.62,z-.102],[x-.67,1.62,z-.123],.107,.100,24);
  p.cylinder('steel',[x-.65,1.62,z-.12],[feeder.spout[0],feeder.spout[1],feeder.spout[2]],.081,.067,24);
  p.box('graphite',[x+.266,1.44,z+.10],[.062,.12,.10],.014);
  p.cylinder('graphite',[x+.16,1.24,z+.10],[x+.14,1.24,z+.10],.032,.032,12);
  p.pipe('rubber',[[x+.27,1.44,z+.10],[x+.30,1.39,z+.10],[x+.24,1.32,z+.10],[x+.16,1.24,z+.10]],.013);
}

function pondInstruments(float:Parts, sensors:Parts) {
  const bx=8.1,bz=4.2;
  // The float surrounds the original acoustic probe cable and antenna.
  float.cylinder('amber',[bx,1.24,bz],[bx,1.36,bz],.15,.255,36);
  float.cylinder('graphite',[bx,1.36,bz],[bx,1.40,bz],.266,.266,36);
  float.cylinder('amber',[bx,1.40,bz],[bx,1.50,bz],.252,.215,36);
  float.cylinder('paint',[bx,1.50,bz],[bx,1.53,bz],.217,.202,36);
  float.cylinder('amber',[bx,1.53,bz],[bx,1.57,bz],.202,.16,36);
  sensors.cylinder('steel',[bx,1.57,bz],[bx,1.59,bz],.134,.134,24);
  sensors.cylinder('paint',[bx,1.59,bz],[bx,1.70,bz],.099,.095,24);
  sensors.cylinder('teal',[bx,1.70,bz],[bx,1.734,bz],.086,.081,24);
  sensors.cylinder('steel',[bx,1.735,bz],[bx,1.77,bz],.052,.035);
  sensors.cylinder('paint',[bx,2.12,bz],[bx,2.26,bz],.028,.021);
  for(const sign of [-1,1]){
    const x=bx+sign*.139;
    sensors.pipe('steel',[[x,1.55,bz-.05],[x,1.60,bz-.045],[x,1.616,bz],[x,1.60,bz+.045],[x,1.55,bz+.05]],.008);
  }

  // The bank mast stays immersed. Its strain relief, bolted saddle and sealed
  // transmitter stand on the coping, above the three original sampling depths.
  const x=12.20,z=6.80;
  sensors.box('graphite',[x,1.363,z],[.22,.031,.16],.009);
  sensors.cylinder('steel',[x,1.38,z],[x,1.48,z],.053,.047);
  for(const dx of [-.076,.076])sensors.cylinder('steel',[x+dx,1.384,z],[x+dx,1.397,z],.014,.014,6);
  sensors.cylinder('amber',[x,1.53,z],[x,1.545,z],.040);
  sensors.box('graphite',[x,1.734,z],[.188,.171,.132],.022);
  sensors.box('paint',[x,1.734,z+.067],[.173,.155,.015],.008);
  sensors.box('teal',[x,1.756,z+.077],[.066,.022,.005],.002);
  sensors.cylinder('steel',[x-.05,1.65,z],[x-.05,1.622,z],.024,.020,12);
  sensors.pipe('rubber',[[x-.05,1.625,z],[x-.05,1.60,z],[x-.044,1.587,z],[x-.029,1.585,z]],.008);
}

export function farmServices() {
  const group=new T.Group(), finishes=materials(), routeFinishes=materials();
  const network=new Parts(routeFinishes),water=new Parts(routeFinishes),body=new Parts(finishes),float=new Parts(finishes),sensors=new Parts(finishes);
  routes(network,water);feederCase(body);pondInstruments(float,sensors);
  const meshes:T.Mesh[]=[
    ...network.finish(group,'network','site','Sealed network service'),
    ...water.finish(group,'waterloop','site','Buried irrigation and takeoffs'),
    ...body.finish(group,'actuators','pond','Pond feeder'),
    ...float.finish(group,'base','pond','Water monitoring float'),
    ...sensors.finish(group,'sensors','pond','Pond sampling instruments')
  ];
  const tag=(mesh:T.Mesh,name:string,layer:string)=>{mesh.name=name;mesh.userData={layer,region:'pond',kind:'solid',category:'equipment'};mesh.layers.enable(waterReflectionLayer);group.add(mesh);meshes.push(mesh);};
  const indicator=new T.MeshStandardMaterial({color:0x9bb6a4,emissive:0x799f8c,emissiveIntensity:.52,roughness:.27});
  const led=new T.Mesh(new T.CapsuleGeometry(.012,.14,3,12),indicator);led.rotation.z=Math.PI/2;led.position.set(feeder.x,1.731,feeder.z+.244);tag(led,'Feeder status lamp','actuators');
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=200;const ctx=canvas.getContext('2d')!;
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const display=new T.Mesh(new T.PlaneGeometry(.278,.151),new T.MeshBasicMaterial({map:texture,toneMapped:false}));display.position.set(feeder.x,1.59,feeder.z+.281);tag(display,'Metered feed · local readout','actuators');
  Object.assign(display.userData,{station:'pond',localFeeder:true});
  const plate=document.createElement('canvas');plate.width=640;plate.height=128;const ink=plate.getContext('2d')!;
  ink.fillStyle='#d4dcce';ink.fillRect(0,0,640,128);ink.fillStyle='#263735';ink.font='bold 90px sans-serif';ink.fillText('FD–01',18,96);
  ink.font='bold 32px sans-serif';ink.fillText('12 g',342,55);ink.fillRect(345,74,66,5);
  for(let i=0;i<13;i++)ink.fillRect(462+i*12,26,2+i%4,74);
  const decal=new T.CanvasTexture(plate);decal.colorSpace=T.SRGBColorSpace;
  const plaque=new T.Mesh(new T.PlaneGeometry(.34,.069),new T.MeshStandardMaterial({map:decal,roughness:.56,metalness:.28}));plaque.position.set(feeder.x,2.676,feeder.z+.454);tag(plaque,'Feeder engraved identification plate','actuators');
  const rotor=new T.Mesh(new T.BoxGeometry(.116,.016,.025),finishes.amber);rotor.position.set(feeder.x-.40,1.62,feeder.z+.063);tag(rotor,'Auger rotation witness','actuators');
  const grain=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:0xc19a5d,roughness:.85}),30);
  grain.count=0;grain.frustumCulled=false;grain.instanceMatrix.setUsage(T.DynamicDrawUsage);tag(grain,'Metered pellets','water');
  const tmp=new T.Object3D(),point={x:0,y:0,z:0};let last='';
  return {group,meshes,update(age:number,enabled:boolean,wet:boolean,recorded:boolean) {
    const dosing=age>=0&&age<4.4,zh=getLocale()==='zh';
    const status=!enabled?'hold':dosing?'dosing':recorded?'logged':'ready';
    const key=zh+'/'+status;
    if(key!==last){
      last=key;const signal=!enabled?'#e9b56d':dosing?'#78e6be':'#91c3b4';
      indicator.emissive.set(signal);indicator.emissiveIntensity=dosing?1.8:.53;
      ctx.fillStyle='#152c2d';ctx.fillRect(0,0,384,200);ctx.fillStyle='#adc7bc';ctx.font='24px sans-serif';ctx.fillText('FD–01',18,35);
      const label={hold:zh?'低氧暂停':'O₂ HOLD',dosing:zh?'定量投放':'DOSING',logged:zh?'已投 12 g':'12 g LOGGED',ready:zh?'已就绪':'READY'}[status];
      ctx.fillStyle=signal;ctx.font='bold 44px "Segoe UI",sans-serif';ctx.fillText(label,16,103);
      ctx.fillRect(19,130,344,3);ctx.font='23px sans-serif';ctx.fillText(zh?'单次 12 g · 模拟':'12 g / TEST · SIM',19,174);texture.needsUpdate=true;
    }
    if(dosing)rotor.rotation.z=age*14.;
    let n=0;if(wet&&age>=0&&age<5.4)for(let i=0;i<30;i++){
      if(!pelletFlight(i,age,point))continue;
      tmp.position.set(point.x,point.y,point.z);tmp.rotation.set(i,age*3,0);tmp.scale.set(.013,.010,.019);tmp.updateMatrix();grain.setMatrixAt(n++,tmp.matrix);
    }
    grain.count=n;if(n)grain.instanceMatrix.needsUpdate=true;
  }};
}
