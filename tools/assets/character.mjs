import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFieldClips } from './character-motion.mjs';

/** Authored field technician. One skinned surface with a reproducible procedural source. */
export function createTechnician() {
  const root = new T.Group(); root.name = 'Field_Researcher_HD';
  const palette = [
    ['technical-jacket', 0x758677, .86], ['work-trousers', 0x505951, .91], ['skin', 0xbe9273, .68], ['safety-vest', 0xd98b34, .77], ['boots-gloves', 0x383631, .79], ['equipment', 0x596461, .47], ['reflective-piping', 0xd8e4cf, .39], ['visor', 0x273943, .20], ['hair', 0x3c3129, .82]
  ];
  const materials = palette.map(([name, color, roughness]) => { const m = new T.MeshStandardMaterial({ color, roughness }); m.name = name; return m; });
  const bones = [], named = {};
  const bone = (name, parent, pos) => { const b = new T.Bone(); b.name = name; b.position.set(...pos); (parent || root).add(b); bones.push(b); named[name] = b; return b; };
  const hips = bone('hips', null, [0, .90, 0]), chest = bone('chest', hips, [0, .20, 0]), neck = bone('neck', chest, [0, .43, 0]);
  const shoulderL = bone('shoulderL', chest, [.225, .32, 0]), elbowL = bone('elbowL', shoulderL, [0, -.27, 0]);
  const shoulderR = bone('shoulderR', chest, [-.225, .32, 0]), elbowR = bone('elbowR', shoulderR, [0, -.27, 0]);
  const hipL = bone('hipL', hips, [.095, -.015, 0]), kneeL = bone('kneeL', hipL, [0, -.40, 0]);
  const hipR = bone('hipR', hips, [-.095, -.015, 0]), kneeR = bone('kneeR', hipR, [0, -.40, 0]);
  const ankleL = bone('ankleL', kneeL, [0, -.354, 0]), ankleR = bone('ankleR', kneeR, [0, -.354, 0]);
  const wristL = bone('wristL', elbowL, [0, -.241, 0]), wristR = bone('wristR', elbowR, [0, -.241, 0]);
  root.updateMatrixWorld(true);
  const pieces = [], headPieces = [];
  const add = (geo, b, position, material, head = false) => {
    if (geo.index) geo = geo.toNonIndexed(); geo.translate(...position); geo.applyMatrix4(b.matrixWorld);
    const count = geo.attributes.position.count, indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
    const index = bones.indexOf(b); for (let i = 0; i < count; i++) { indices[i * 4] = index; weights[i * 4] = 1; }
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4)); geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
    pieces.push({ geo, material, head }); if (head) headPieces.push(pieces.length - 1);
  };
  const oval = (x, y, z) => new T.SphereGeometry(1, 24, 16).scale(x, y, z);
  const softBox = (w, h, d, r = .015) => new RoundedBoxGeometry(w, h, d, 3, r);
  const limb = (r, h) => new T.CapsuleGeometry(r, h, 8, 20);
  function garment(profile, depth, seed) {
    const g = new T.LatheGeometry(profile.map(([y,r])=>new T.Vector2(r,y)),32), p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(x,z);
      const fold=1+.030*Math.sin(5*a+3*y+seed)+.023*Math.cos(9*a-11*y+seed);
      p.setXYZ(i,x*fold,y,z*depth*fold);
    }
    g.computeVertexNormals();return g;
  }
  function tape(points,w) {
    const g=new T.BufferGeometry(),v=[],uv=[],indices=[];
    points.forEach(([x,y,z],i)=>{v.push(x-w/2,y,z,x+w/2,y,z);uv.push(0,i/(points.length-1),1,i/(points.length-1));if(i){const j=2*i;indices.push(j-2,j-1,j,j-1,j+1,j);}});
    g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
  }
  add(garment([[-.145,.08],[-.118,.142],[-.085,.156],[0,.162],[.06,.146],[.085,.08]],.77,2),hips,[0,0,0],1);
  const jacket = new T.LatheGeometry([new T.Vector2(.143,-.13),new T.Vector2(.16,-.06),new T.Vector2(.177,.10),new T.Vector2(.195,.25),new T.Vector2(.18,.36),new T.Vector2(.09,.435),new T.Vector2(.052,.445)],40);jacket.scale(1,1,.66);
  add(jacket, chest, [0,0,0], 0);
  // The vest must sit proud of the jacket everywhere along its height, and its reflective
  // rings proud of the vest; anything inside the shell is invisible dead geometry.
  add(garment([[-.07,.167],[-.04,.173],[.042,.182],[.095,.179],[.17,.190],[.25,.201],[.33,.196],[.375,.168],[.405,.122]],.72,.8),chest,[0,0,0],3);
  for (const [y,r] of [[.04,.188],[.085,.187]]) {const ring=new T.CylinderGeometry(r,r+.002,.019,40,1,true);ring.scale(1,1,.75);add(ring,chest,[0,y,0],6);}
  for(const s of [-1,1])add(tape([[.073*s,.10,.14],[.103*s,.24,.137],[.118*s,.32,.126],[.096*s,.398,.089],[.092*s,.423,0],[.098*s,.395,-.088],[.113*s,.32,-.130],[.096*s,.23,-.142],[.068*s,.097,-.139]],.025),chest,[0,0,0],6);
  add(new T.TorusGeometry(.069, .013, 8, 32).rotateX(Math.PI / 2), neck, [0, .013, 0], 0);
  for (const x of [-.105, .105]) { add(softBox(.085, .055, .022, .005), chest, [x, .18, .146], 5); add(softBox(.078, .016, .012, .004), chest, [x, .315, .146], 6); }
  add(softBox(.24, .016, .012, .004), chest, [0, .20, .152], 6);
  add(softBox(.014, .36, .011, .003), chest, [0, .23, .141], 6);
  add(softBox(.29, .036, .235, .008), hips, [0, .025, 0], 4);
  add(softBox(.048, .036, .017, .005), hips, [0, .025, .125], 5);
  for(const s of [-1,1]){
    add(softBox(.104,.072,.013,.009).rotateY(s*.19),hips,[s*.073,-.065,-.111],1);
    add(softBox(.052,.047,.013,.003),hips,[s*.082,.022,-.116],1);
  }
  add(softBox(.057,.084,.040,.008),hips,[-.12,.008,-.106],4);
  add(new T.CylinderGeometry(.004,.006,.075,8),hips,[-.137,.082,-.109],4);
  add(limb(.045, .07), neck, [0, .035, 0], 2);
  add(oval(.087, .117, .085), neck, [0, .15, .002], 2, true);
  add(oval(.066, .047, .071), neck, [0, .085, .020], 2, true);
  add(oval(.018, .028, .019), neck, [0, .145, .086], 2, true);
  // A continuous cropped hairline descends to the nape beneath the cap.
  const hairline = new T.SphereGeometry(1,32,15,0,Math.PI*2,0,Math.PI*.72);
  const scalp = hairline.attributes.position, scalpNormals = hairline.attributes.normal, direction = new T.Vector3();
  for(let i=0;i<scalp.count;i++){
    const angle=Math.atan2(scalp.getX(i),scalp.getZ(i));
    const topToHem=1-hairline.attributes.uv.getY(i);
    const hem=1.70-.43*Math.cos(angle)+.027*Math.sin(5*angle);
    const polar=topToHem*hem, x=Math.sin(polar)*Math.sin(angle), y=Math.cos(polar), z=Math.sin(polar)*Math.cos(angle);
    scalp.setXYZ(i,.089*x,.15+.12*y,.002+.087*z);
    direction.set(x/.089,y/.12,z/.087).normalize();
    scalpNormals.setXYZ(i,direction.x,direction.y,direction.z);
  }
  add(hairline,neck,[0,0,0],8,true);
  add(oval(.024,.004,.006),neck,[0,.119,.078],8,true);
  for (const x of [-1, 1]) { add(oval(.015, .025, .014), neck, [x * .087, .145, 0], 2, true); add(oval(.018, .007, .006), neck, [x * .033, .167, .077], 7, true); add(softBox(.04, .005, .005, .001), neck, [x * .034, .184, .076], 4, true); }
  add(oval(.092, .062, .091), neck, [0, .235, -.003], 8, true);
  add(softBox(.19, .014, .12, .012), neck, [0, .205, .051], 8, true);
  add(softBox(.045, .017, .01, .004), neck, [0, .248, .086], 6, true);
  // Reinforced seams follow the cap dome and sit beneath its crown button.
  for(const angle of [-.82,.82,2.3,-2.3]){
    const pts=[.18,.50,.83,1.14,1.47].map(t=>new T.Vector3(
      Math.sin(angle)*.093*Math.sin(t),.235+.062*Math.cos(t),-.003+Math.cos(angle)*.092*Math.sin(t)));
    add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),10,.0015,5,false),neck,[0,0,0],4,true);
  }
  add(oval(.009,.004,.009),neck,[0,.298,-.003],4,true);
  // Gusseted rear vest pocket, drainage eyelets and a working zipper pull.
  add(softBox(.16,.075,.025,.008),chest,[0,.014,-.124],0);
  add(softBox(.17,.022,.028,.004).rotateX(-.12),chest,[0,.048,-.13],3);
  for(const x of [-.055,.055])add(new T.CylinderGeometry(.004,.004,.004,8).rotateX(Math.PI/2),chest,[x,-.01,-.137],5);
  add(new T.TorusGeometry(.007,.002,6,12),chest,[.002,.250,.15],5);
  for (const [shoulder, elbow, wrist, hip, knee, ankle] of [[shoulderL, elbowL, wristL, hipL, kneeL, ankleL], [shoulderR, elbowR, wristR, hipR, kneeR, ankleR]]) {
    const side=shoulder===shoulderL?1:-1;
    add(garment([[-.286,.046],[-.258,.055],[-.226,.062],[-.209,.057],[-.167,.065],[-.094,.069],[-.035,.077],[.015,.069],[.052,.047],[.064,.012]],.93,side),shoulder,[0,0,0],0);
    add(garment([[-.25,.039],[-.227,.047],[-.208,.054],[-.19,.049],[-.152,.058],[-.13,.055],[-.072,.061],[-.013,.063],[.035,.050]],.89,side*2),elbow,[0,0,0],0);
    add(garment([[-.012,.044],[.010,.046]],.89,1),elbow,[0,-.237,0],4);
    add(softBox(.065, .07, .022, .009), shoulder, [0, -.10, .057], 3);
    add(softBox(.066, .018, .018, .004), elbow, [0, -.19, .047], 6);
    add(oval(.046, .06, .029), wrist, [0, -.039, .005], 4);
    for (let j = 0; j < 4; j++) add(limb(.008, .040), wrist, [-.026 + j * .017, -.079, .012], 4);
    add(limb(.012,.028).rotateZ(-side*.42),wrist,[-side*.035,-.052,.022],4);
    add(garment([[-.429,.054],[-.398,.061],[-.363,.068],[-.34,.065],[-.275,.077],[-.19,.087],[-.10,.095],[-.024,.099],[.041,.081]],1.03,side*2),hip,[0,0,0],1);
    add(garment([[-.363,.048],[-.345,.064],[-.322,.057],[-.303,.062],[-.27,.056],[-.222,.060],[-.172,.068],[-.115,.074],[-.060,.070],[.010,.069],[.032,.052]],1.04,side),knee,[0,0,0],1);
    add(softBox(.022,.117,.087,.009),hip,[side*.081,-.18,-.008],0);
    add(softBox(.024,.023,.093,.004),hip,[side*.084,-.126,-.009],1);
    add(softBox(.09, .08, .028, .02), knee, [0, -.03, .057], 4);
    add(softBox(.114, .105, .235, .025), ankle, [0, -.031, .055], 4);
    add(softBox(.12, .022, .24, .008), ankle, [0, -.076, .055], 5);
    for (let j = 0; j < 3; j++) add(softBox(.066, .008, .01, .002), ankle, [0, .014 + j * .017, .14], 6);
  }
  // Mount the field computer and all its face details in one local coordinate system.
  function tabletPart(geometry, position, material) {
    geometry.translate(...position).rotateX(-.65);
    add(geometry,elbowR,[0,-.27,.128],material);
  }
  tabletPart(softBox(.172,.019,.23,.009),[0,0,0],4);
  tabletPart(softBox(.158,.006,.212,.003),[0,.011,0],5);
  tabletPart(softBox(.138,.003,.177,.001),[0,.015,.003],7);
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    if((row===0&&col===3)||(row===3&&col===0))continue;
    tabletPart(new T.BoxGeometry(.021,.0009,.021),[-.043+col*.029,.0172,-.054+row*.029],row===2&&col===1?3:0);
  }
  tabletPart(new T.BoxGeometry(.096,.001,.004),[0,.0172,.067],6);
  for(const x of [-.076,.076])for(const z of [-.101,.101])
    tabletPart(new T.CylinderGeometry(.003,.003,.002,6),[x,.015,z],4);
  // A shock-resistant field watch sits over the left cuff.
  add(softBox(.084,.021,.053,.006),wristL,[.001,.018,-.003],4);
  add(softBox(.038,.027,.010,.004),wristL,[.012,.018,-.034],5);
  add(softBox(.029,.019,.003,.001),wristL,[.012,.018,-.041],7);
  add(new T.CylinderGeometry(.009, .009, .128, 12), wristL, [.026, -.122, .012], 5);
  add(new T.CylinderGeometry(.012, .012, .025, 12), wristL, [.026, -.063, .012], 3);
  const byMaterial = materials.map((_, index) => mergeGeometries(pieces.filter(p => p.material === index).map(p => p.geo), false));
  const merged = mergeGeometries(byMaterial, true);
  const mesh = new T.SkinnedMesh(merged, materials); mesh.name = 'Researcher_skin'; mesh.castShadow = true; mesh.receiveShadow = true;
  root.add(mesh); const skeleton = new T.Skeleton(bones); mesh.bind(skeleton); root.userData.headGroups = headPieces; root.userData.generatedBy = 'tools/assets/character.mjs';
  // Map each mesh group to the shared authored material rather than duplicating material instances.
  merged.groups.forEach((g, i) => g.materialIndex = i);
  const clips = createFieldClips();
  root.animations = clips;
  return { root, mesh, bones: named, clips };
}
