import { stationById } from './stations.ts';

export const views = ['overview','entrance','compute','field','pond','aqua','control','north'];
export const regions = ['overview','compute','plotA','plotB','plotC','pond','aqua','control'];
export const scenarios = ['normal','drought','oxygen','nutrient'];
export type Page = 'farm'|'story'|'design'|'architecture'|'notes';
const filenames: Record<Page,string> = {farm:'index',story:'story',design:'design',architecture:'architecture',notes:'notes'};
const valid = (value:string|null,allowed:string[],fallback:string) => value && allowed.includes(value) ? value : fallback;
export function regionForView(view:string){return view==='field'?'plotB':['entrance','north'].includes(view)?'overview':valid(view,regions,'overview');}
export function viewForRegion(region:string){return /^plot[ABC]$/.test(region)?'field':valid(region,views,'overview');}
export function sceneSelection(query:URLSearchParams){
  const station=stationById(query.get('station'));
  return {view:valid(query.get('view'),views,station?.view || viewForRegion(query.get('region')||'overview')),scenario:valid(query.get('scenario'),scenarios,'normal')};
}
export function notesSelection(query:URLSearchParams){
  return {region:valid(query.get('region'),regions,regionForView(sceneSelection(query).view)),scenario:valid(query.get('scenario'),scenarios,'normal')};
}
export function documentHref(page:Page,view:string,scenario:string,station?:string){
  const safe=sceneSelection(new URLSearchParams({view,scenario}));
  const query=new URLSearchParams(page==='notes'?{region:regionForView(safe.view),scenario:safe.scenario}:safe);
  const device=stationById(station);if(device)query.set('station',device.id);
  return './'+filenames[page]+'.html?'+query;
}
export function updatePageLinks(view:string,scenario:string,station?:string){
  const lang=new URLSearchParams(location.search).get('lang');
  document.querySelectorAll<HTMLAnchorElement>('a[data-page-link]').forEach(a=>{
    const href=documentHref(a.dataset.pageLink as Page,view,scenario,station);
    a.href=href+((lang==='en'||lang==='zh')?'&lang='+lang:'');
  });
}
