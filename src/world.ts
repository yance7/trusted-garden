import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { growth, growthTransform, type AppState, type Obstacle } from './state';
import { createTelemetry } from './telemetry';
import { readAsset, readJSON } from './network';
import { preparePreviews, TextureDelivery, type DeliveryManifest } from './textures';
import { waterAtRest, type FarmWaterControls } from './ripple';
import { FieldClimate, plantMotion, waxyMaize, weatheredSurface } from './field-climate';
import { createVegetation } from './field-vegetation';
import { createWetland, riceGround } from './field-habitat';
import { openPondTank, waterReflectionLayer } from './field-water';
import { createBuildingDetails, farmGlazing, openFarmDoors } from './field-buildings';
import { walkSurvey } from './walk-survey';
import { detailBudgetBytes } from './delivery-policy';
import { farmServices } from './farm-services';
import { feedingDuration } from './feeding';
export const assetURL = (path: string) => new URL(`assets/${path}`, document.baseURI).href;
export interface World { root: T.Group; meshes: T.Mesh[]; solids: T.Object3D[]; obstacles: Obstacle[]; ground:Obstacle[]; manifest: { stats: Record<string, number> }; delivery:TextureDelivery; startFeeding():void; setFeedEvent(at?: string):void; feedAge():number; update(state: AppState, time: number, player?: T.Vector3 | null, water?: FarmWaterControls): void; waterRipple(): number[][]; dispose(): void }
export async function loadWorld(onProgress: (value: number, message: string) => void, renderer:T.WebGLRenderer): Promise<World> {
  const json = (file: string) => readJSON<any>(assetURL(file));
  const [manifest, inventory, deliveryManifest] = await Promise.all([json('manifest.json'), json('inventory.json'),readJSON<DeliveryManifest>(assetURL('delivery.json'))]);
  let modelProgress=0,previewProgress=0;
  const modelBytes=manifest.stats.modelBytes||1,previewBytes=deliveryManifest.textures.reduce((sum,map)=>sum+map.previewBytes,0)||1;
  const report=()=>onProgress(.08+.86*(modelProgress*modelBytes+previewProgress*previewBytes)/(modelBytes+previewBytes),modelProgress<1?'Loading detailed farm geometry':`Preparing materials · ${Math.round(previewProgress*deliveryManifest.textures.length)} / ${deliveryManifest.textures.length}`);
  const previewPromise=preparePreviews(deliveryManifest,assetURL,completed=>{previewProgress=completed/deliveryManifest.textures.length;report();});
  let model:ArrayBuffer,previews:Awaited<typeof previewPromise>;
  try{[model,previews]=await Promise.all([
    readAsset(assetURL(manifest.model),{expectedBytes:manifest.stats.modelBytes,onProgress:(loaded,total)=>{modelProgress=Math.min(1,loaded/total);report();}}),
    previewPromise
  ]);}catch(error){void previewPromise.then(p=>p.dispose(),()=>{});throw error;}
  const resourceErrors:string[]=[];const manager=new T.LoadingManager();manager.onError=url=>resourceErrors.push(url);
  manager.setURLModifier(previews.resolve);
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(model,assetURL('')).finally(previews.dispose);
  if(resourceErrors.length){gltf.scene.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();for(const m of(Array.isArray(o.material)?o.material:[o.material])){for(const value of Object.values(m))if(value instanceof T.Texture)value.dispose();m.dispose();}}});throw new Error(`Required texture/resource could not be loaded: ${resourceErrors.map(u=>u.split('/').pop()).join(', ')}`);}
  const root = gltf.scene, meshes: T.Mesh[] = [], solids: T.Object3D[] = [], materialCache = new Map<string, T.Material>();
  const climate = new FieldClimate(), replaced: T.Mesh[] = [];
  let waterNormal: T.Texture | null = null, boardMaterial: T.MeshStandardMaterial | undefined, grassMaterial: T.MeshStandardMaterial | undefined;
  const overlayTargets: { material: T.MeshStandardMaterial; base: T.Color; region: string }[] = [];
  const growers: { mesh: T.Mesh; position: number[]; scale: number[]; factor: number }[] = [];
  root.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const meta = object.userData, original = object.material as T.MeshStandardMaterial;
    const desc = original.userData, importedName = String(desc.name || original.name);
    const oldMaize = /^plot[ABC]$/.test(meta.region) && (/^corn-/.test(importedName) || /^source-(57|58|59|60|68|69|70|71|72|73|74)-solid$/.test(importedName));
    if (desc.kind === 'water' || desc.kind === 'bubble' || oldMaize || meta.grass || (meta.region === 'pond' && /^(source-(27|28|62|63)-solid|fish-fin-)/.test(importedName))) {
      if (desc.kind === 'water' && original.normalMap) waterNormal = original.normalMap;
      if (desc.family === 'grass') grassMaterial = original;
      replaced.push(object); return;
    }
    if (meta.region === 'pond' && importedName === 'source-5-solid') openPondTank(object);
    openFarmDoors(object, importedName, meta.region);
    meta.baseScale=object.scale.toArray(); meta.basePosition=object.position.toArray();
    const materialKey=`${original.uuid}-${meta.region}`;
    let material = materialCache.get(materialKey) as T.MeshStandardMaterial | undefined;
    if (!material) {
      if (desc.kind === 'glass') {
        material = farmGlazing(climate, importedName === 'source-31-glass' || importedName === 'source-66-glass');
      } else {
        material = original.clone(); material.envMapIntensity = .65;
        if (desc.family === 'metal') { material.normalScale.setScalar(.12); material.roughness = Math.max(.22, material.roughness); }
        if (desc.cutout) { material.side = T.DoubleSide; material.alphaTest = .42; material.transparent = false; material.roughness = .82; }
        for (const tex of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) if (tex) tex.anisotropy = desc.family === 'metal' ? 4 : 8;
        if (desc.emissive) { material.emissive.copy(material.color); material.emissiveIntensity = 4.5; }
        const plant = meta.grass ? 'grass' : ['plant','tree','shrub'].includes(meta.category) && ['leaf','stalk','grass'].includes(desc.family) ? (meta.category === 'tree' ? 'tree' : 'crop') : undefined;
        const veined = /^corn-.*-leaf/.test(importedName);
        if (plant || ['wood','soil','turf'].includes(desc.family)) {
          material.onBeforeCompile = shader => {
            if (plant) plantMotion(shader, climate, plant);
            if (veined) waxyMaize(shader);
            if (['wood','soil','turf'].includes(desc.family)) weatheredSurface(shader, climate, desc.family);
          };
          material.customProgramCacheKey = () => `field-${desc.family}-${plant}-${veined}`;
        }
        if (desc.family === 'wood' && meta.region === 'pond') boardMaterial = material;
      }
      material.userData.originalColor = material.color.clone(); materialCache.set(materialKey, material);
    }
    object.material = material; object.castShadow = meta.kind === 'solid' && !meta.grass; object.receiveShadow = true;
    meshes.push(object);
    if (meta.kind === 'solid' && !meta.grass && (['architecture','tree','shrub','ground'].includes(meta.category) || (meta.region === 'pond' && meta.layer === 'base') || /^corn-.*-leaf/.test(importedName))) object.layers.enable(waterReflectionLayer);
    if (meta.kind === 'glass') object.renderOrder = 4;
    if (!overlayTargets.some(t => t.material === material)) overlayTargets.push({ material, base: material.userData.originalColor as T.Color, region: String(meta.region) });
    if (meta.category === 'plant' && /^plot/.test(meta.region)) growers.push({ mesh: object, position: meta.basePosition, scale: meta.baseScale, factor: meta.region === 'plotB' ? 1.045 : meta.region === 'plotC' ? .93 : 1 });
    if (meta.kind === 'solid' && !['plant', 'tree', 'shrub', 'ground', 'water'].includes(meta.category)) solids.push(object);
  });
  // All survey objects remain in the source inventory. These water bodies and animals use the measured geometry above.
  for (const mesh of replaced) { mesh.removeFromParent(); mesh.geometry.dispose(); }
  const vegetation = createVegetation(climate,inventory.sourceObjects,grassMaterial), wetland = createWetland(climate, waterNormal, boardMaterial), buildings = createBuildingDetails(climate, inventory.sourceObjects);
  const services=farmServices();root.add(vegetation.group, wetland.group, buildings.group,services.group);
  solids.push(...services.meshes.filter(mesh=>mesh.name.startsWith('Pond feeder ·')));
  for (const mesh of vegetation.meshes) if (mesh.userData.region === 'rice') mesh.layers.enable(waterReflectionLayer);
  meshes.push(...vegetation.meshes,...wetland.meshes,...buildings.meshes,...services.meshes);
  for (const mesh of [...vegetation.meshes,...wetland.surfaces.map(s=>s.mesh)]) {
    const material=mesh.material;
    if (!(material instanceof T.MeshStandardMaterial) || mesh.userData.region==='site' || mesh.name.includes('pendant dew') || overlayTargets.some(target=>target.material===material)) continue;
    overlayTargets.push({material,base:material.color.clone(),region:mesh.userData.region});
  }
  const telemetry=createTelemetry(root,inventory);
  const budgetOverride=Number(new URLSearchParams(location.search).get('textureBudgetMB'))||0;
  const deviceMemory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory;
  const delivery=new TextureDelivery(renderer,root,deliveryManifest,assetURL,{budgetBytes:detailBudgetBytes(deviceMemory,budgetOverride)});
  onProgress(.94, 'Preparing field technician');
  const { ground, obstacles } = walkSurvey(inventory, riceGround);
  const calmColor = new T.Color(0x477c69), stressColor = new T.Color(0xd3843e);
  let overlayKey = '', growthDay = -1, layerKey = '';
  let feedStart=-Infinity,feedEvent:string|undefined;
  const feedAge=()=>{const age=performance.now()/1000-feedStart;return age>=0&&age<feedingDuration?age:-1;};
  return { root, meshes, solids, obstacles, ground, manifest, delivery,feedAge,
    startFeeding(){feedStart=performance.now()/1000;},
    setFeedEvent(at){
      if(at===feedEvent)return;feedEvent=at;
      feedStart=at?performance.now()/1000-Math.max(0,(Date.now()-Date.parse(at))/1000):-Infinity;
    },
    update(state, time, player, water = waterAtRest) {
      telemetry.update(state);
      climate.update(state.weather,time,player);
      const lite = state.quality === 'performance' || (state.quality === 'auto' && renderer.getPixelRatio() <= Math.min(2,devicePixelRatio)*.70);
      const nextLayers = Object.keys(state.layers).map(k => `${k}:${state.layers[k] !== false}`).join('|');
      if (nextLayers !== layerKey) { layerKey = nextLayers; for (const mesh of meshes) mesh.visible = state.layers[mesh.userData.layer] !== false; }
      vegetation.update(state.day,growth(state.day),lite);
      const age=feedAge();
      wetland.update(time,state.weather,state.time,water,lite,state.layers.water !== false,age);
      services.update(age,water.aerating,state.layers.water!==false&&state.layers.actuators!==false,Boolean(feedEvent));
      buildings.update(state.time,state.layers.base !== false);
      const nextOverlay = state.overlay ? state.scenario : '';
      if (nextOverlay !== overlayKey) {
        overlayKey = nextOverlay;
        for (const target of overlayTargets) {
          if (!state.overlay) { target.material.color.copy(target.base); continue; }
          const risky = state.scenario === 'drought' ? target.region === 'plotB' || target.region === 'plotC' : state.scenario === 'oxygen' ? target.region === 'pond' : state.scenario === 'nutrient' ? target.region === 'aqua' || target.region === 'plotA' : false;
          target.material.color.copy(target.base).lerp(risky ? stressColor : calmColor, .22);
        }
      }
      if (state.day !== growthDay) {
        growthDay = state.day; const g = growth(state.day);
        for (const p of growers) { const s = g * p.factor, t = growthTransform(p.position, p.scale, s); p.mesh.position.fromArray(t.position); p.mesh.scale.fromArray(t.scale); }
      }
    },
    waterRipple() { return wetland.surfaces.map(surface => surface.offset.toArray()); },
    dispose() { delivery.dispose();telemetry.dispose();wetland.dispose();vegetation.dispose(); const textures = new Set<T.Texture>(); root.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); if (o instanceof T.InstancedMesh) o.dispose(); const m = o.material as T.MeshStandardMaterial; for (const v of Object.values(m)) if (v instanceof T.Texture) textures.add(v); } }); textures.forEach(t => t.dispose()); new Set(meshes.map(m => m.material as T.Material)).forEach(m => m.dispose()); }
  };
}
