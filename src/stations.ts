export type StationId = 'control' | 'soil' | 'aquaponics' | 'pond' | 'crop' | 'vision' | 'log';
export type Language = 'en' | 'zh';
export type Bilingual = Record<Language, string>;

export interface Station {
  id: StationId;
  object: string;
  view: string;
  title: Bilingual;
  location: Bilingual;
  position: [number, number, number];
  eye: [number, number, number];
}

// The older video wall has an opaque backplate in front of the three source
// display meshes. Mount their active faces together on its accessible side.
const wallFace = -9.535;
export const stations: Station[] = [
  { id: 'control', object: 'Control_Screen', view: 'control', title: { en: 'Inspection desk', zh: '巡检工作台' }, location: { en: 'Control pavilion', zh: '控制室' }, position: [3.65, 1.44, -10.975], eye: [3.65, 1.90, -12.55] },
  { id: 'soil', object: 'Compute_Fertigation_Screen', view: 'field', title: { en: 'Soil & irrigation', zh: '土壤与灌溉' }, location: { en: 'Field valve cabinet', zh: '田间阀控柜' }, position: [-3.41, 1.34, -2.665], eye: [-3.41, 1.61, -3.8] },
  { id: 'aquaponics', object: 'Compute_Aqua_PLC_Screen', view: 'aqua', title: { en: 'Aquaponics loop', zh: '鱼菜共生循环' }, location: { en: 'Greenhouse PLC', zh: '温室控制柜' }, position: [6.3, 1.16, -5.35], eye: [6.3, 1.80, -6.4] },
  { id: 'pond', object: 'Compute_WallDisplay_1', view: 'pond', title: { en: 'Pond signals', zh: '鱼塘声像' }, location: { en: 'Pond monitoring display', zh: '鱼塘监测屏' }, position: [3.17, 2.62, wallFace], eye: [2.90, 1.90, -12.04] },
  { id: 'crop', object: 'Compute_WallDisplay_0', view: 'field', title: { en: 'Maize comparison', zh: '玉米小区对照' }, location: { en: 'Field comparison display', zh: '试验田对照屏' }, position: [2.12, 2.62, wallFace], eye: [2.95, 1.90, -12.04] },
  { id: 'vision', object: 'Compute_WallDisplay_2', view: 'control', title: { en: 'Fish-eye imaging', zh: '鱼眼图像评估' }, location: { en: 'Post-harvest imaging desk', zh: '采后成像台' }, position: [4.22, 2.62, wallFace], eye: [3.23, 1.90, -12.04] },
  { id: 'log', object: 'Compute_TraceabilityKiosk_Screen', view: 'entrance', title: { en: 'Traceability kiosk', zh: '溯源终端' }, location: { en: 'Entrance kiosk', zh: '入口记录台' }, position: [-2.7, 1.17, -12.605], eye: [-2.7, 1.80, -13.9] }
];
const approachPoints = [
  ...stations.map(station => ({ id:station.id, x:station.position[0], z:station.position[2], distance:station.object.startsWith('Compute_WallDisplay') ? 3 : 2.6 })),
  { id:'pond' as const, x:5.9, z:6.1, distance:3.2 },
  { id:'pond' as const, x:12.70, z:6.50, distance:3.0 },
  { id:'crop' as const, x:-5.1, z:.4, distance:3.3 }
];
export function nearbyStations(position: {x:number;z:number}): StationId[] {
  const here = approachPoints.map(point=>({point, distance:Math.hypot(position.x-point.x,position.z-point.z)}));
  return [...new Set(here.filter(({point,distance})=>distance<=point.distance).sort((a,b)=>a.distance-b.distance).map(({point})=>point.id))];
}

export function stationById(id: string | null | undefined): Station | undefined {
  return stations.find(station => station.id === id);
}

export function stationHref(id: StationId) {
  const station = stationById(id)!;
  return `./index.html?view=${station.view}&station=${station.id}`;
}
