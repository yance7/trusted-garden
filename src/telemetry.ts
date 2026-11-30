import * as T from 'three';
import { getLocale } from './locale';
import { eventText, farmReadings, getSession, inspectionStages, loopNodes, observed, plots, pondWindows, researchOperations, researchProgress, sampleNames, stageDecision, type ResearchSession, type Sample } from './research.ts';
import { researchAsset } from './station-evidence.ts';
import { stations, type Language, type Station, type StationId } from './stations.ts';
import type { AppState } from './state';

interface InventoryObject { name:string; layer:string; bounds:{ center:number[]; size:number[]; lo:number[] } }
interface Panel { station:Station; mesh:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>; ctx:CanvasRenderingContext2D; texture:T.CanvasTexture; housing?:T.Mesh<T.BoxGeometry,T.MeshStandardMaterial> }
interface ScreenColors { background:string; field:string; ink:string; highlight:string; quiet:string }
const palettes: Record<StationId,ScreenColors> = {
  control: {background:'#16332f',field:'#24463e',ink:'#f3f4de',highlight:'#b8e3a4',quiet:'#a9cbbc'},
  soil: {background:'#322e24',field:'#514738',ink:'#fbedd0',highlight:'#e7b568',quiet:'#d4c0a0'},
  aquaponics:{background:'#103932',field:'#214b41',ink:'#edffde',highlight:'#8ad9bb',quiet:'#b0c6b5'},
  pond:{background:'#143345',field:'#26495a',ink:'#edf6e9',highlight:'#83dcd9',quiet:'#afc9c7'},
  crop:{background:'#2c3c29',field:'#43513b',ink:'#f5f3cf',highlight:'#c1da7a',quiet:'#c0c8a2'},
  vision:{background:'#352f3d',field:'#524652',ink:'#fbefdf',highlight:'#ecc39d',quiet:'#ceb8bf'},
  log:{background:'#e7e7d4',field:'#cdd4bb',ink:'#273c32',highlight:'#366650',quiet:'#526753'}
};
const weatherNames: Record<string,[string,string]> = { clear:['Clear','晴'], overcast:['Overcast','阴'],rain:['Rain','雨'],wind:['Wind','风'],storm:['Storm','雷雨'] };
const samples: Sample[] = ['high','fresh','low'];

function draw(panel: Panel, session: ResearchSession, state: AppState, locale: Language, image: (name:string)=>HTMLImageElement | undefined) {
  const { ctx, texture, station } = panel, id = station.id, p = palettes[id];
  const t = (en: string, zh: string) => locale === 'zh' ? zh : en;
  const width = id === 'log' ? 360 : 600, height = id === 'log' ? 440 : 360;
  ctx.setTransform(ctx.canvas.width/width,0,0,ctx.canvas.height/height,0,0);
  const rect = (x:number,y:number,w:number,h:number,color:string) => { ctx.fillStyle=color;ctx.fillRect(x,y,w,h); };
  function text(value: string, x:number, y:number, size:number, color = p.ink, weight = 600, maxWidth=width-x-14) {
    ctx.fillStyle=color;ctx.font=`${weight} ${size}px "Segoe UI","Microsoft YaHei",sans-serif`;ctx.fillText(value,x,y,maxWidth);
  }
  function line(points:number[][], color:string, weight:number) {
    ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(const [x,y] of points.slice(1)) ctx.lineTo(x,y);
    ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
  }
  function ring(x:number,y:number,r:number,color:string) { ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=5;ctx.stroke(); }
  const r=farmReadings(session), ops=researchOperations(session);
  const heading = (sub: string) => { text(station.title[locale],22,49,39);text(sub,24,78,20,p.quiet,500); };
  const footer = (label: string) => { rect(0,height-36,width,36,p.field);text(label,22,height-11,19,p.ink,550); };
  rect(0,0,width,height,p.background);
  switch(id) {
    case 'control': {
      heading(t('Human review · farm simulation','人工审核 · 农场模拟'));
      const progress = researchProgress(session);
      const values = [[t('Soil C','C 区水分'),`${r.shallow}%`],[t('Pond O₂','鱼塘溶氧'),`${r.oxygen}`],[t('Return','回水流量'),`${r.flow}`]];
      values.forEach(([name,value],i) => { const x=22+i*188;rect(x,106,178,105,p.field);text(name,x+10,135,22,p.quiet);text(value,x+9,192,47,p.highlight); });
      text(t('Inspection','巡检进度'),22,250,24);text(`${progress.done}/${progress.total}`,455,252,33,p.highlight);
      inspectionStages.forEach((stage,i)=>rect(23+i*112,270,100,15,stageDecision(session,stage)?p.highlight:p.field));
      const weather = weatherNames[state.weather] || ['Weather','天气'];
      footer(`${t('Day','生长日')} ${state.day}   ·   ${weather[locale === 'zh' ? 1 : 0]}   ·   ${t('Operator desk','操作台')}`); break;
    }
    case 'soil': {
      heading(t('Plot C · paired-depth probes','C 区 · 双深度探针'));
      for (const [i,[depth,value,control]] of [[10,r.shallow,plots.A.shallow],[30,r.deep,plots.A.deep]].entries()) {
        const y=117+i*78; text(`${depth} cm`,24,y+6,25,p.quiet);text(`${value.toFixed(1)}%`,426,y+20,43);
        rect(24,y+21,370,19,p.field);rect(24,y+21,value*10,19,p.highlight);rect(24+control*10,y+14,4,32,p.ink);
      }
      text(t('Bar · C   |   mark · control A','柱条 · C 区   |   刻线 · A 区对照'),24,291,22,p.quiet);
      footer(ops.irrigating ? t('Irrigation pulse applied','已执行一次灌溉') : stageDecision(session,'soil') ? t('Valve held for review','暂缓阀门动作') : t('Valve awaits review','阀门待审核'));break;
    }
    case 'crop': {
      heading(t('Seven-day height change · simulated','七天株高变化 · 模拟'));
      const rows = [['A',plots.A.growth,plots.A.shallow],['B',plots.B.growth,plots.B.shallow],['C',plots.C.growth,r.shallow]] as const;
      rows.forEach(([name,growth,water],i)=>{const x=38+i*183, h=growth*8;rect(x,220-h,108,h,p.highlight);text(`+${growth}%`,x,210-h,23);text(name,x,259,32);text(`${water}%`,x,289,23,p.quiet);});
      line([[22,224],[573,224]],p.quiet,2);footer(t('A control   ·   B COS   ·   C low input','A 对照   ·   B 壳寡糖   ·   C 低投入'));break;
    }
    case 'pond': {
      const last = session.events.filter(e=>e.type.startsWith('pond-')).at(-1);
      const cue = pondWindows.find(c=>`pond-${c.key}`===last?.type) ?? pondWindows[1];
      heading(t('Paired sound and surface events','水声与水面事件对照'));
      text(`${r.oxygen.toFixed(1)}`,26,153,65,p.highlight);text('mg/L O₂',165,148,26);
      text(`${cue.from}–${cue.to} s`,433,146,32,p.quiet);
      rect(23,172,552,110,p.field);
      const x = (at:number) => 36+(at-cue.from)*258;
      for(const at of cue.splashes.slice(0,cue.rises)) ring(x(at),195,8,p.ink);
      if(cue.key==='glare') text(t('Glare','反光'),36,203,20);
      line([[35,220],[562,220]],p.quiet,1);
      for (let i=0;i<111;i++) {
        const at = cue.from+i/55;
        const amp=cue.splashes.reduce<number>((v,s)=>v+(at>=s?Math.exp(-(at-s)*12):0),0);
        const h=2+amp*(12+14*Math.abs(Math.sin(i*2.2)));
        rect(35+i*4.72,250-h,3,2*h,p.highlight);
      }
      footer(observed(session,'feed-pulse') ? t('FD–01 · 12 g trial logged','FD–01 · 已投放 12 克模拟试料') : ops.aerating ? t('Aeration on · feeder ready','模拟增氧开启 · 投喂机就绪') : stageDecision(session,'pond') ? t('Aeration deferred · feeder held','暂缓增氧 · 投喂暂停') : t('Standby pump · feeder held','雨后低速循环 · 低氧暂停投喂'));break;
    }
    case 'aquaponics': {
      heading(t('Recirculation · greenhouse PLC','温室控制柜 · 循环水路'));
      const points=[[100,148],[470,148],[470,235],[100,235]];
      line([...points,points[0]],p.highlight,5);text('→',265,147,40,p.highlight);text('←',265,240,40,p.highlight);
      loopNodes.forEach((n,i)=>{const [x,y]=points[i];rect(x-78,y-21,156,42,observed(session,`loop-${n.key}`)?p.highlight:p.field);text(n.title[locale],x-64,y+8,23,observed(session,`loop-${n.key}`)?p.background:p.ink,600,132);});
      text(`${t('Return','回水')}  ${r.flow.toFixed(1)} L/min`,24,302,32);
      footer(ops.circulating ? t('Pump adjusted','已调节回水泵') : stageDecision(session,'aquaponics') ? t('Pump adjustment deferred','暂缓水泵调节') : t('Trace the four water stages','追踪四段水路'));break;
    }
    case 'vision': {
      const last = session.events.filter(e=>e.station==='vision').at(-1);
      const sample = last?.sample ?? samples.find(s=>last?.type===`eye-${s}`) ?? 'high';
      heading(t('FishFreshNetV1 · recorded Grad-CAM','FishFreshNetV1 · 预计算 Grad-CAM'));
      for (const [i,key] of ['eye','gradcam'].entries()) {
        const x = 36+i*270;
        rect(x,93,240,168,p.field);const photo=image(`${sample}-${key}.webp`);
        if(photo) ctx.drawImage(photo,x+36,93,168,168);else text(i?'Grad-CAM':'MFED v2',x+42,190,26,p.quiet);
        text(i?'Grad-CAM':t('Photograph','原图'),x,294,25);
      }
      footer(`${t('Dataset label','数据集标签')} · ${sampleNames[sample][locale]}   |   Ce Yan`);break;
    }
    case 'log': {
      heading(t('Local inspection record','本地巡检记录'));
      text(String(session.events.length).padStart(2,'0'),24,158,69,p.highlight);
      text(t('entries','条记录'),136,151,26);
      const entries=session.events.slice(-4).reverse();
      if(!entries.length) text(t('Awaiting observations','等待首项观察'),24,219,25,p.quiet);
      entries.forEach((event,i)=>{const y=188+i*47;rect(22,y+2,9,9,p.highlight);text(eventText(event,locale),42,y+16,21,p.ink,550);line([[42,y+27],[331,y+27]],p.field,2);});
      footer(observed(session,'signoff') ? t('Inspection signed','已签署巡检') : `${t('Inspection','巡检')} ${String(session.run).padStart(2,'0')}`);break;
    }
  }
  texture.needsUpdate = true;
}

export function createTelemetry(root: T.Group, inventory: { sourceObjects: InventoryObject[] }) {
  const panels: Panel[] = [];
  for(const station of stations) {
    const object = inventory.sourceObjects.find(entry=>entry.name===station.object);
    if(!object) continue;
    const {bounds:b}=object, canvas=document.createElement('canvas');
    canvas.width=station.id==='log'?384:640;
    canvas.height=Math.round(canvas.width*b.size[1]/b.size[0]);
    const ctx=canvas.getContext('2d'); if(!ctx) continue;
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    const mesh=new T.Mesh(new T.PlaneGeometry(b.size[0]*.965,b.size[1]*.94),new T.MeshBasicMaterial({map:texture,toneMapped:false}));
    mesh.name=`Instrument_${station.id}`;mesh.rotation.y=Math.PI;
    mesh.position.set(station.position[0],station.position[1],Math.min(station.position[2],b.lo[2]-.006));
    mesh.userData.layer=object.layer;mesh.userData.station=station.id;root.add(mesh);
    let housing:Panel['housing'];
    if(station.id==='control') {
      // Bring the active face and its monitor casing in front of the intersecting desk post.
      housing=new T.Mesh(new T.BoxGeometry(b.size[0],b.size[1],.055),new T.MeshStandardMaterial({color:0x253632,roughness:.48,metalness:.25}));
      housing.position.z=-.033;mesh.add(housing);
    }
    panels.push({station,mesh,texture,ctx,housing});
  }
  const images = new Map<string,HTMLImageElement>();
  let imageRevision=0, signature='', prior:ResearchSession | undefined, disposed=false;
  function sourceImage(file:string) {
    let image=images.get(file);
    if(!image) {
      image=new Image();images.set(file,image);
      image.onload=()=>{if(!disposed)imageRevision++;};
      image.src=researchAsset(file);
    }
    return image.complete && image.naturalWidth ? image : undefined;
  }
  return {
    update(state: AppState) {
      const session=getSession(), language=getLocale();
      for(const p of panels) p.mesh.visible=state.layers[p.mesh.userData.layer]!==false;
      const next=`${language}:${state.day}:${state.weather}:${imageRevision}`;
      if(prior===session && signature===next) return;
      prior=session;signature=next;
      for(const panel of panels) draw(panel,session,state,language,sourceImage);
    },
    dispose() {
      disposed=true;
      for(const img of images.values()) img.onload=null;
      for(const panel of panels) { root.remove(panel.mesh);panel.mesh.geometry.dispose();panel.mesh.material.dispose();panel.texture.dispose();panel.housing?.geometry.dispose();panel.housing?.material.dispose(); }
    }
  };
}
