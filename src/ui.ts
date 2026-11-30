import * as T from 'three';
import content from './content.json';
import { advanceTour, type AppState, type Quality } from './state';
import { updateFlow } from './flow';
import type { Controls } from './controls';
import { sceneSelection, documentHref, updatePageLinks, regionForView } from './navigation';
import { localized as t, getLocale } from './locale';
import { fieldText, referenceNote } from './field-copy';
import { stations, stationById, type StationId } from './stations';

export const byId = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const views = content.views as Record<string, {story:string[];target:number[]}>;
const tourOrder = ['entrance','control','compute','field','pond','aqua','north','overview'];
const pluralQuery = (key: string) => document.querySelectorAll<HTMLElement>(`[data-${key}]`);

export interface FieldActions {
  enter(): void;
  station(id?: StationId): void;
  mute(): void;
}
export class UI {
  entered = false;
  guideOpen = false;
  activeStation?: StationId;
  private activePhoto?:string;
  private entryParams = new URLSearchParams(location.search);
  private entry = sceneSelection(this.entryParams);
  private tourIndex = 0;
  private guideBeforePhoto = false;
  private tourTime = 0;
  private elapsed = 0;
  private lastAutoLabel = '';
  private captionTimer = 0;
  private labels: {element: HTMLButtonElement; position: T.Vector3; name: string}[] = [];
  private readonly projected = new T.Vector3();
  private readonly direction = new T.Vector3();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(public state: AppState, public controls: Controls, private snapshot: () => void, private scale: () => number, private actions: FieldActions) {
    this.state.scenario = this.entry.scenario;
    this.state.view = this.entry.view;
    this.activeStation = stationById(this.entryParams.get('station'))?.id;
    for (const [key, handler] of Object.entries({
      view:(value:string)=>this.focus(value), w:(value:string)=>this.weather(value),
      mode:(value:string)=>this.mode(value as AppState['mode']),
      s:(value:string)=>{state.scenario=value;this.renderReference();this.sync();},
      layer:(value:string)=>{state.layers[value]=!state.layers[value];this.sync();}
    })) pluralQuery(key).forEach(el=>el.onclick=()=>handler(el.dataset[key]!));
    for (const quality of ['auto','high','performance','photo'] as Quality[]) byId('quality-'+quality).onclick=()=>{state.quality=quality;this.sync();};
    const buttons: Record<string,string> = {v8Walk:'walk',v8Exit:'walk',v7Sundial:'sundial',v7Cinema:'cinematic',v7Shot:'snapshot',v7Full:'fullscreen',v7Reset:'reset',resetViewBtn:'reset',v7Photo:'photo',v7ExitPhoto:'photo',v7Help:'help',dataBtn:'drawer',tourBtn:'tour',labelSwitch:'labels',dataOverlay:'overlay'};
    for (const [id, action] of Object.entries(buttons)) byId(id).onclick=()=>this.action(action);
    byId('guideToggle').onclick=()=>this.setGuide(!this.guideOpen);
    byId('guideClose').onclick=()=>this.setGuide(false);
    byId('quickSound').onclick=()=>actions.mute();
    byId('inspectRoute').onclick=()=>{this.setGuide(false);actions.station();};
    byId('enterBtn').onclick=()=>this.enter(false);
    byId('inspectEntry').onclick=()=>this.enter(true);
    byId('v8First').onclick=()=>{controls.setPerson('first');this.sync();};
    byId('v8Third').onclick=()=>{controls.setPerson('third');this.sync();};
    byId('v7HelpClose').onclick=()=>byId<HTMLDialogElement>('hdHelp').close();
    byId('prevTour').onclick=()=>this.next(-1); byId('nextTour').onclick=()=>this.next(1);
    byId<HTMLInputElement>('v7Tod').oninput=e=>{state.time=Number((e.target as HTMLInputElement).value)/100;state.sundial=false;this.sync();};
    byId<HTMLInputElement>('daySlider').oninput=e=>{state.day=Number((e.target as HTMLInputElement).value);this.setDay();};
    byId<HTMLSelectElement>('hdMobileView').onchange=e=>this.focus((e.target as HTMLSelectElement).value);
    byId<HTMLSelectElement>('hdMobileMode').onchange=e=>this.mode((e.target as HTMLSelectElement).value as AppState['mode']);
    for (const station of stations) {
      const button = document.createElement('button'); button.type='button';button.dataset.device=station.id;
      button.onclick=()=>{this.setGuide(false);actions.station(station.id);};byId('deviceList').append(button);
    }
    for (const [name,coordinates] of content.labels) {
      const el=document.createElement('button'), point=new T.Vector3(...coordinates as [number,number,number]); el.className='hotspot';el.type='button';
      el.onclick=()=>{let closest='overview',distance=Infinity;for(const [id,v] of Object.entries(views)){const d=this.projected.fromArray(v.target).distanceToSquared(point);if(d<distance){distance=d;closest=id;}}this.focus(closest);};
      byId('labels').append(el);this.labels.push({element:el,position:point,name:String(name)});
    }
    this.joystick();
    document.addEventListener('keydown',event=>{
      if (document.querySelector('dialog[open]')) return;
      if(state.photo && (event.key==='Escape'||event.code==='KeyH')){
        event.preventDefault();event.stopImmediatePropagation();this.action('photo');return;
      }
      if(event.key==='Escape' && this.guideOpen){
        event.preventDefault();event.stopImmediatePropagation();
        if(byId('drawer').classList.contains('open')){this.action('drawer');byId('dataBtn').focus();}else {state.tour=false;this.setGuide(false);}
      }else if(event.code==='KeyM' && this.entered && !(event.target as Element)?.matches('input,select,textarea')){
        event.preventDefault();this.setGuide(!this.guideOpen);
      }
    },true);
    window.addEventListener('resize',()=>this.sync(false));
    window.addEventListener('garden:language',()=>this.translate());
    this.translate();
    byId<HTMLInputElement>('v7Tod').value=String(state.time*100);
  }
  private joystick(){
    const stick=byId('hdJoystick'),knob=stick.firstElementChild as HTMLElement;
    let pointer=-1;
    const steer=(e:PointerEvent)=>{const r=stick.getBoundingClientRect(),radius=Math.max(1,r.width/2-22);let dx=(e.clientX-r.left-r.width/2)/radius,dy=(e.clientY-r.top-r.height/2)/radius;const length=Math.hypot(dx,dy);if(length>1){dx/=length;dy/=length;}knob.style.transform=`translate(${dx*radius}px,${dy*radius}px)`;this.controls.setTouch(dx,-dy);};
    stick.onpointerdown=e=>{if(pointer!==-1)return;pointer=e.pointerId;stick.setPointerCapture(pointer);steer(e);};
    stick.onpointermove=e=>{if(pointer===e.pointerId)steer(e);};
    const release=()=>{pointer=-1;knob.style.transform='';this.controls.setTouch(0,0);};
    stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=release;
  }
  private enter(inspect:boolean){
    if(this.entered)return;
    this.entered=true;
    byId('hero').classList.add('hidden');document.body.classList.add('hd-entered');
    if(['view','region','station','scenario'].some(key=>this.entryParams.has(key)))this.controls.focus(this.entry.view,true);
    else {this.state.view='entrance';this.controls.enterBoardwalk();}
    this.actions.enter();this.refreshStory();this.renderReference();this.sync();byId('gl').focus();
    if(inspect || this.activeStation)this.actions.station(this.activeStation);
  }
  setGuide(open:boolean){
    this.guideOpen=open;byId('fieldGuide').hidden=!open;document.body.classList.toggle('guide-open',open);
    byId('guideToggle').setAttribute('aria-expanded',String(open));this.controls.keys.clear();this.controls.setTouch(0,0);
    if(open){if(document.pointerLockElement)document.exitPointerLock();byId('guideClose').focus();}
    else if(this.entered)byId('gl').focus();
    this.sync(false);
  }
  focus(view:string,photo?:string){
    if(!views[view])return;
    this.activePhoto=photo;this.activeStation=undefined;this.controls.focus(view);this.refreshStory();this.renderReference();this.sync();
  }
  private mode(value:AppState['mode']){
    this.state.mode=value;
    if(value==='spatial')this.state.overlay=false;
    else{this.state.labels=true;this.focus('compute');if(value==='flow')byId('drawer').classList.add('open');}
    this.sync();
  }
  private next(offset:number){
    this.tourIndex=(this.tourIndex+offset+tourOrder.length)%tourOrder.length;this.focus(tourOrder[this.tourIndex]);
  }
  private refreshStory(){
    const story=views[this.state.view]?.story || views.overview.story;
    ['storyKicker','storyTitle','storyCopy'].forEach((id,i)=>byId(id).textContent=fieldText(story[i]));
  }
  private renderReference(){
    const note=referenceNote(this.state.scenario,regionForView(this.state.view));
    byId('drawerType').textContent=note.type;byId('drawerTitle').textContent=note.title;byId('drawerDesc').textContent=note.desc;
    byId('metrics').innerHTML=note.metrics.map(([label,value,detail])=>`<div class="metric"><span>${label}</span><b>${value}</b><small>${detail}</small></div>`).join('');
    byId('decision').innerHTML=note.decision;byId('trace').innerHTML=note.trace.map(([time,kind,text])=>`<div class="trace-row"><time>${time}</time><div><b>${kind}</b> · ${text}</div></div>`).join('');
  }
  weather(value:string){
    const w=content.weather[value as keyof typeof content.weather];if(!w)return;
    this.state.weather=value;byId('weatherName').textContent=fieldText(w.name);
    for(const [id,label]of Object.entries({wTemp:w.temp+'°',wRh:w.rh+'%',wWind:w.wind.toFixed(1),wRain:w.rain.toFixed(1)}))byId(id).textContent=label;
    byId('weatherAction').textContent=fieldText(w.action)+' · '+t('Simulated','模拟');this.sync(false);
  }
  private setDay(){byId('dayText').textContent=t('Day '+this.state.day,'第 '+this.state.day+' 天');}
  private translate(){
    for(const station of stations)document.querySelector<HTMLElement>(`[data-device="${station.id}"]`)!.textContent=station.title[getLocale()];
    for(const label of this.labels)label.element.textContent=fieldText(label.name);
    this.refreshStory();this.renderReference();this.weather(this.state.weather);this.setDay();this.lastAutoLabel='';
  }
  toast(message:string){const el=byId('hd-toast');el.textContent=message;el.classList.add('visible');clearTimeout(this.captionTimer);this.captionTimer=window.setTimeout(()=>el.classList.remove('visible'),2600);}
  action(name:string){
    const s=this.state;
    if(name.startsWith('view:')){this.focus(name.slice(5));return;}
    switch(name){
      case 'walk': if(!s.walkMode)s.tour=false;this.controls.setWalk(!s.walkMode);break;
      case 'person': if(s.walkMode)this.controls.setPerson(s.person==='first'?'third':'first');break;
      case 'weather': {const keys=Object.keys(content.weather);this.weather(keys[(keys.indexOf(s.weather)+1)%keys.length]);break;}
      case 'drawer': if(!this.guideOpen)this.setGuide(true);byId('drawer').classList.toggle('open');break;
      case 'tour': s.tour=!s.tour;this.tourTime=0;if(s.tour){this.tourIndex=-1;this.next(1);}break;
      case 'snapshot': this.snapshot();break;
      case 'fullscreen': if(document.fullscreenElement)void document.exitFullscreen();else void document.documentElement.requestFullscreen().catch(()=>this.toast(t('Fullscreen unavailable','浏览器未开放全屏')));break;
      case 'reset': s.cinematic=false;this.focus('overview');break;
      case 'photo':
        s.photo=!s.photo;
        document.body.classList.toggle('hd-photo',s.photo);
        if(s.photo){this.guideBeforePhoto=this.guideOpen;if(this.guideOpen)this.setGuide(false);}
        else if(this.guideBeforePhoto){this.guideBeforePhoto=false;this.setGuide(true);}
        break;
      case 'help': byId<HTMLDialogElement>('hdHelp').showModal();break;
      case 'escape': if(s.photo){s.photo=false;document.body.classList.remove('hd-photo');}else if(this.guideOpen)this.setGuide(false);else if(s.walkMode)this.controls.setWalk(false);s.tour=false;break;
      case 'labels': s.labels=!s.labels;break;
      case 'overlay': s.overlay=!s.overlay;break;
      case 'sundial': s.sundial=!s.sundial;break;
      case 'cinematic': s.cinematic=!s.cinematic;break;
    }
    this.sync();
  }
  sync(writeUrl=true){
    const s=this.state;
    updatePageLinks(s.view,s.scenario,this.activeStation);byId<HTMLAnchorElement>('drawerNotes').href=documentHref('notes',s.view,s.scenario,this.activeStation);
    if(this.entered&&writeUrl){const url=new URL(location.href);url.searchParams.set('view',s.view);url.searchParams.set('scenario',s.scenario);if(this.activeStation)url.searchParams.set('station',this.activeStation);else url.searchParams.delete('station');
      if(this.activeStation||s.walkMode)this.activePhoto=undefined;
      if(this.activePhoto)url.searchParams.set('photo',this.activePhoto);else url.searchParams.delete('photo');
      if(url.href!==location.href)history.replaceState(history.state,'',url);}
    const drawerOpen=byId('drawer').classList.contains('open');byId('dataBtn').setAttribute('aria-expanded',String(drawerOpen));
    for(const [id,pressed]of Object.entries({tourBtn:s.tour,v8Walk:s.walkMode,v8First:s.person==='first',v8Third:s.person==='third',v7Sundial:s.sundial,v7Cinema:s.cinematic,v7Photo:s.photo,labelSwitch:s.labels,dataOverlay:s.overlay}))byId(id).setAttribute('aria-pressed',String(pressed));
    for(const [key,value] of Object.entries({mode:s.mode,view:s.view,w:s.weather,s:s.scenario})){
      for(const el of pluralQuery(key))el.setAttribute(key==='view'?'aria-current':'aria-pressed',String(el.dataset[key]===value));
    }
    for(const el of pluralQuery('layer'))el.setAttribute('aria-pressed',String(s.layers[el.dataset.layer!]!==false));
    for(const q of ['auto','high','performance','photo'])byId('quality-'+q).setAttribute('aria-pressed',String(s.quality===q));
    byId<HTMLSelectElement>('hdMobileView').value=s.view;byId<HTMLSelectElement>('hdMobileMode').value=s.mode;
    byId('hdWalkPanel').hidden=!s.walkMode;
    byId('hdJoystick').classList.toggle('visible',this.entered&&s.walkMode&&!this.guideOpen&&(matchMedia('(pointer:coarse)').matches||innerWidth<=760));
    document.body.classList.toggle('hd-walking',s.walkMode);byId('hdCrosshair').classList.toggle('visible',s.walkMode&&s.person==='first'&&!this.guideOpen);
  }
  private drawMap(camera:T.Camera){
    const ctx=byId<HTMLCanvasElement>('hdMap').getContext('2d')!;ctx.fillStyle='#e6ecdd';ctx.fillRect(0,0,300,148);
    const x=(n:number)=>150+n*6.4,z=(n:number)=>74+n*4.2;
    ctx.fillStyle='#a7bd90';for(const row of [-7.4,0,7.2])ctx.fillRect(x(-15),z(row-2.5),70,21);
    ctx.fillStyle='#8cafaa';ctx.beginPath();ctx.ellipse(x(9.5),z(5.1),22,14,0,0,Math.PI*2);ctx.fill();ctx.fillRect(x(-9.45),z(10.65),38,10);
    ctx.fillStyle='#b3c5b6';ctx.fillRect(x(6),z(-10.8),48,32);ctx.fillStyle='#b4a386';ctx.fillRect(x(-1),z(-13),44,16);
    camera.getWorldDirection(this.direction);const px=x(camera.position.x),pz=z(camera.position.z);ctx.fillStyle='#183c32';ctx.beginPath();ctx.arc(px,pz,3,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#183c32';ctx.beginPath();ctx.moveTo(px,pz);ctx.lineTo(px+this.direction.x*15,pz+this.direction.z*13);ctx.stroke();
  }
  currentLocation(){
    if(!this.state.walkMode)return this.state.view;
    const {x,z}=this.controls.position;
    if(x>12.2 && z>8)return 'entrance';
    if(x< -3 && z>10)return 'north';
    if(x< -4)return 'field';
    if(x>5 && z>1)return 'pond';
    if(x>6 && z<0)return 'aqua';
    if(z< -8)return 'control';
    return 'entrance';
  }
  update(dt:number,camera:T.Camera){
    if(this.state.tour&&!this.reducedMotion.matches){const clock=advanceTour(this.tourTime,dt);this.tourTime=clock.time;for(let i=0;i<clock.steps;i++)this.next(1);}
    this.elapsed+=dt;if(this.elapsed<.12)return;this.elapsed=0;
    const s=this.state;
    const clock=`${String(Math.floor(6+s.time*14)).padStart(2,'0')}:${String(Math.floor((s.time*14%1)*60)).padStart(2,'0')}`;
    byId('hudClock').textContent=clock+' · '+fieldText(content.weather[s.weather as keyof typeof content.weather].name);
    const current=this.currentLocation();
    const view=document.querySelector<HTMLElement>(`[data-view="${current}"]`);if(view)byId('whereAmI').textContent=view.textContent;
    if(this.guideOpen){
      this.drawMap(camera);byId('hdClock').textContent=clock;byId<HTMLInputElement>('v7Tod').value=String(Math.round(s.time*100));
      const auto=t('Auto','自动')+' · '+Math.round(this.scale()*100)+'%';if(auto!==this.lastAutoLabel){byId('quality-auto').textContent=auto;this.lastAutoLabel=auto;}
    }
    updateFlow(s.mode,camera);
    for(const label of this.labels){
      const p=this.projected.copy(label.position).project(camera);const visible=this.entered&&s.labels&&!s.walkMode&&p.z<1&&p.z>-1&&Math.abs(p.x)<.97&&Math.abs(p.y)<.91;
      label.element.style.display=visible?'block':'none';
      if(visible){label.element.style.left=(p.x*.5+.5)*innerWidth+'px';label.element.style.top=(-p.y*.5+.5)*innerHeight+'px';}
    }
  }
}
