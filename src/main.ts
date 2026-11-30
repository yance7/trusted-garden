import * as T from 'three';
import './styles/scene.css';
import './style.css';
import { initNavigation } from './pages/navigation';
import { localized as t, getLocale } from './locale';
import { createState, shadowSignature } from './state';
import { Controls } from './controls';
import { Environment } from './environment';
import { loadWorld } from './world';
import { Character } from './character';
import { UI, byId } from './ui';
import { showTextureStatus } from './textures';
import { AdaptiveScale } from './adaptive';
import { Soundscape } from './soundscape';
import { mountStationConsole } from './station-console';
import { stationById, type Station } from './stations';
import { getSession, researchOperations, subscribeResearch } from './research';
import { fieldPhotos } from './field-photos';
import {sceneSelection} from './navigation';

interface GardenAPI {
  ready:boolean; getState():unknown; stats():Record<string,unknown>;
  focus(view:string):void; setTime(value:number):void;
  photograph(id:string):void; useStation(id:string):void; sample():void;
  measureFrames(count:number):Promise<number[]>;
}
declare global {interface Window {__garden?:GardenAPI}}
const canvas=byId<HTMLCanvasElement>('gl'), state=createState(), loading=byId('loading');
const request=new URLSearchParams(location.search), reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
state.time=.11;
if(['performance','photo','high'].includes(request.get('quality') || ''))state.quality=request.get('quality') as typeof state.quality;
initNavigation();

function loadFailure(message:string, detail?:unknown) {
  loading.style.display='block';loading.replaceChildren();
  const label=document.createElement('strong');label.textContent=message;loading.append(label);
  if(detail){const copy=document.createElement('small');copy.id='hdLoadError';copy.textContent=detail instanceof Error?detail.message:String(detail);loading.append(copy);}
  const retry=document.createElement('button');retry.id='hdRetry';retry.textContent=t('Retry','重新加载');retry.onclick=()=>location.reload();loading.append(retry);
}
async function boot(){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;renderer.info.autoReset=false;
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(48,innerWidth/innerHeight,.055,460);
  let ui:UI;
  const controls=new Controls(camera,canvas,state,action=>ui?.action(action));
  const environment=new Environment(renderer,scene,camera);
  const entryPhoto=request.get('photo');
  const world=await loadWorld((fraction,msg)=>{
    byId<HTMLProgressElement>('hdProgress').value=fraction;
    const display=getLocale()==='en'?msg:(msg.toLowerCase().includes('material')?'正在准备材质':'正在载入三维农场');
    byId('hdLoadMessage').textContent=display;
  },renderer);
  const character=await Character.load();
  scene.add(world.root,character.root);
  await controls.configure(world.obstacles,world.solids,world.ground);
  if(['view','region','station','scenario'].some(key=>request.has(key)))controls.focus(sceneSelection(request).view,true);
  else controls.previewBoardwalk();
  let captionTimeout=0;
  const sound=new Soundscape(caption=>{
    byId('soundCaption').textContent=caption;
    clearTimeout(captionTimeout);captionTimeout=window.setTimeout(()=>{byId('soundCaption').textContent='';},2500);
  });
  character.onFootstep=contact=>sound.footstep(contact);
  const mirrorSound=()=>{
    byId('quickSound').textContent=sound.preferences.muted?t('Sound off','声音关'):t('Sound on','声音开');
    byId('quickSound').setAttribute('aria-pressed',String(!sound.preferences.muted));
    byId<HTMLInputElement>('soundVolume').value=String(Math.round(sound.preferences.volume*100));
    byId<HTMLInputElement>('soundCaptions').checked=sound.preferences.captions;
    if(!sound.preferences.captions)byId('soundCaption').textContent='';
    window.dispatchEvent(new Event('garden:soundchange'));
  };
  let operations=researchOperations(getSession()), lastEvent=getSession().events.at(-1)?.id;
  world.setFeedEvent(getSession().events.find(event=>event.type==='feed-pulse')?.at);
  const unsubscribe=subscribeResearch(session=>{
    world.setFeedEvent(session.events.find(event=>event.type==='feed-pulse')?.at);
    operations=researchOperations(session);const recent=session.events.at(-1);
    if(recent && recent.id!==lastEvent)controls.perform(recent.type.startsWith('plot-')||recent.type==='soil-profile'?'sample':'touch');
    lastEvent=recent?.id;
  });
  function approach(station:Station){
    state.view=station.view;
    const [x,y,z]=station.eye, [tx,ty,tz]=station.position;
    const pitch=Math.atan2(ty-y,Math.hypot(tx-x,tz-z));
    if(!state.walkMode)controls.setPerson('first');
    if(!controls.approach([x,z],[tx,tz],pitch,ty)){
      controls.focus(station.view,true);controls.transition=0;camera.position.fromArray(station.eye);controls.orbit.target.fromArray(station.position);controls.orbit.update();
    }
    ui.activeStation=station.id;controls.perform('touch');ui.sync();
  }
  const stationConsole=mountStationConsole({
    onFocus:approach,
    onOpenInPlace:station=>{ui.activeStation=station.id;ui.sync();},
    onClose:()=>{if(ui?.entered)canvas.focus();},
    onWatchFeed:replay=>{
      const time=state.time;photograph('feeder');state.time=time;
      if(replay)world.startFeeding();
      sound.feedCycle();
    },
    getSound:()=>sound.preferences
  });
  let snapshotPending=false;
  function snapshot(){snapshotPending=true;}
  function saveRenderedFrame(){
    const width=canvas.width,height=canvas.height,view=state.view;
    canvas.toBlob(blob=>{if(!blob)return;const link=document.createElement('a'),url=URL.createObjectURL(blob);
      link.href=url;link.download=`trusted-garden-${view}-${width}x${height}.png`;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
    },'image/png');
  }
  ui=new UI(state,controls,snapshot,()=>environment.renderScale,{
    enter:()=>{void sound.unlock();environment.enter(state.quality);
      if(entryPhoto&&!ui.activeStation)photograph(entryPhoto);
      world.delivery.prioritize(ui.currentLocation());void world.delivery.start();},
    station:id=>stationConsole.open(id),
    mute:()=>{sound.setMuted(!sound.preferences.muted);void sound.unlock();mirrorSound();}
  });
  byId<HTMLInputElement>('soundVolume').oninput=e=>{sound.setVolume(Number((e.target as HTMLInputElement).value)/100);mirrorSound();};
  byId<HTMLInputElement>('soundCaptions').onchange=e=>{sound.setCaptions((e.target as HTMLInputElement).checked);mirrorSound();};
  window.addEventListener('garden:language',mirrorSound);mirrorSound();
  function photograph(id:string){
    if(!Object.hasOwn(fieldPhotos,id))return;
    const frame=fieldPhotos[id];ui.focus(frame.view,id);controls.transition=0;state.cinematic=state.sundial=false;state.time=frame.time;
    if(id==='pond')ui.weather('rain');
    camera.position.fromArray(frame.eye);controls.orbit.target.fromArray(frame.target);
    camera.lookAt(controls.orbit.target);controls.orbit.update();
    if(ui.guideOpen)ui.setGuide(false);
    renderer.shadowMap.needsUpdate=true;
  }
  if(entryPhoto&&!ui.activeStation)photograph(entryPhoto);
  const photos=document.createElement('div');photos.className='choice-grid';
  const photoTitle=document.createElement('h4');byId('guide-map').append(photoTitle,photos);
  const photoLabels=()=>{photoTitle.textContent=t('Photography locations','摄影取景点');photos.replaceChildren();
    for(const [key,frame]of Object.entries(fieldPhotos)){const b=document.createElement('button');b.type='button';b.textContent=frame[getLocale()];b.onclick=()=>photograph(key);photos.append(b);}
  };
  photoLabels();window.addEventListener('garden:language',photoLabels);
  const probe=byId<HTMLButtonElement>('sampleHere');probe.onclick=()=>{ui.setGuide(false);if(!state.walkMode){controls.setWalk(true);controls.setPerson('third');}controls.perform('sample');ui.sync();};
  const ray=new T.Raycaster(), pointer=new T.Vector2();
  const screens:T.Object3D[]=[];world.root.traverse(node=>{if(node.userData.station)screens.push(node);});
  let downX=0,downY=0;
  canvas.addEventListener('pointerdown',e=>{downX=e.clientX;downY=e.clientY;});
  canvas.addEventListener('pointerup',e=>{
    if(!ui.entered||ui.guideOpen||state.photo||stationConsole.isOpen()||Math.hypot(e.clientX-downX,e.clientY-downY)>5)return;
    const rect=canvas.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    ray.setFromCamera(pointer,camera);ray.far=state.walkMode?4:35;
    const hit=ray.intersectObjects(screens,false).find(row=>row.object.visible);
    if(!hit)return;
    ray.far=hit.distance-.02;
    const blocked=ray.intersectObjects(world.solids,false).some(row=>row.object.visible);
    const id=stationById(hit.object.userData.station)?.id;
    if(id&&!blocked)stationConsole.open(id,!hit.object.userData.localFeeder);
  });
  showTextureStatus(world.delivery);
  world.delivery.prioritize(state.view);
  let lastShadow='',shadowRevision=0,walkShadow=0,lastView='',renderCount=0,renderFps=0,heroAccum=0;
  const adaptive=new AdaptiveScale();let prevQuality=state.quality,previous=performance.now(),lastRender=previous,fpsWindow=previous,hasEntered=false,nearElapsed=0;
  const samplers:{remaining:number;frames:number[];resolve:(frames:number[])=>void}[]=[];
  const stats=()=>{
    const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
    return {triangles:world.manifest.stats.triangles,meshes:world.meshes.length,calls:renderer.info.render.calls,renderedTriangles:renderer.info.render.triangles,
      textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries,modelBytes:world.manifest.stats.modelBytes,headVisible:!character.first,
      activity:character.activity,actionProgress:controls.motion.actionProgress,camera:camera.position.toArray(),position:controls.position.toArray(),renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      canvas:[canvas.width,canvas.height],quality:state.quality,renderScale:environment.renderScale,renderFps,
      waterRipple:world.waterRipple(),feedingAge:world.feedAge(),visibleLayers:state.layers,shadowRevision,textureDelivery:{...world.delivery.state},sound:{...sound.preferences,...sound.status},operations:{...operations}};
  };
  window.__garden={ready:true,getState:()=>({...state,position:controls.position.toArray(),station:ui.activeStation}),stats,focus:view=>ui.focus(view),
    setTime:value=>{state.time=T.MathUtils.clamp(value,0,1);},photograph,useStation:id=>{const station=stationById(id);if(station)stationConsole.open(station.id);},
    sample:()=>controls.perform('sample'),measureFrames:count=>new Promise(resolve=>samplers.push({remaining:Math.min(3600,Math.max(1,count|0)),frames:[],resolve}))};
  byId<HTMLButtonElement>('enterBtn').disabled=byId<HTMLButtonElement>('inspectEntry').disabled=false;loading.style.display='none';
  document.addEventListener('visibilitychange',()=>{previous=lastRender=performance.now();});
  renderer.setAnimationLoop(now=>{
    const elapsed=Math.max(0,(now-previous)/1000),dt=Math.min(.16,elapsed);previous=now;
    const localView=ui.currentLocation();
    if(localView!==lastView){lastView=localView;world.delivery.prioritize(localView);}
    if(state.sundial&&!reducedMotion.matches)state.time=(state.time+dt/80)%1;
    controls.update(dt,elapsed);
    // A fixed instrument camera can sit just behind the parked avatar after a walk.
    // Exclude it from that very near camera volume to keep the device readable.
    const cameraAtPlayer=!state.walkMode && Math.abs(camera.position.y-controls.position.y)<2.7 &&
      (camera.position.x-controls.position.x)**2+(camera.position.z-controls.position.z)**2<1.5;
    character.root.visible=state.layers.base&&!cameraAtPlayer;character.update(controls.position,controls.yaw,controls.speed,dt,state.walkMode&&state.person==='first',now/1000,controls.motion);
    if(state.walkMode){environment.setShadowFocus(controls.position);walkShadow+=dt;
      const animating=controls.speed>.02 || !!controls.motion.action;
      if(walkShadow>(animating?1/12:1)){renderer.shadowMap.needsUpdate=true;walkShadow=0;}
    }
    else environment.setShadowFocus(null);
    world.update(state,now/1000,state.walkMode?controls.position:undefined,operations);environment.update(state,dt);ui.update(dt,camera);
    if(ui.entered){sound.update(camera,state.weather,state.scenario,operations);nearElapsed+=dt;if(nearElapsed>.12){nearElapsed=0;stationConsole.updateNearby(state.walkMode&&!ui.guideOpen&&!state.photo?controls.position:null);}}
    const key=shadowSignature(state);if(key!==lastShadow){renderer.shadowMap.needsUpdate=true;lastShadow=key;shadowRevision++;}
    if(!ui.entered){heroAccum+=dt;if(heroAccum<1/30)return;heroAccum=0;}
    if(ui.entered&&!hasEntered){hasEntered=true;adaptive.reset();lastRender=now;fpsWindow=now;renderCount=0;}
    const frameMs=now-lastRender;lastRender=now;
    if(ui.entered&&state.quality==='auto'){
      if(prevQuality!=='auto'){adaptive.reset();environment.setAutoScale(1);}
      else if(adaptive.record(frameMs,now))environment.setAutoScale(adaptive.scale);
    }
    prevQuality=state.quality;renderCount++;if(now-fpsWindow>=1000){renderFps=Math.round(renderCount*1000/(now-fpsWindow));renderCount=0;fpsWindow=now;}
    for(let i=samplers.length-1;i>=0;i--){const sampler=samplers[i];sampler.frames.push(frameMs);if(--sampler.remaining===0){samplers.splice(i,1);sampler.resolve(sampler.frames);}}
    renderer.info.reset();environment.render();
    // Read immediately after the normal render, before WebGL releases its drawing buffer.
    if(snapshotPending){snapshotPending=false;saveRenderedFrame();}
  });
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();world.delivery.dispose();renderer.setAnimationLoop(null);sound.dispose();loadFailure(t('Graphics interrupted','图形环境已中断'));});
  window.addEventListener('pagehide',e=>{if(!e.persisted){renderer.setAnimationLoop(null);unsubscribe();stationConsole.dispose();sound.dispose();controls.dispose();character.dispose();environment.dispose();world.dispose();}},{once:true});
}
void boot().catch(error=>{console.error(error);loadFailure(t('The farm could not be loaded','未能载入农场'),error);});
