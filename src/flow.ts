import * as T from 'three';
import content from './content.json';
import { getLocale } from './locale';
const point=new T.Vector3();
const anchors:[string,string,number[]][]=[
  ['FIELD GATEWAY','田间网关',[-1.85,1.7,4.25]],['EDGE CONTROL','边缘控制',[3,1.7,-10.9]],
  ['PLOT VALVE','田间阀门',[-3.55,.95,0]],['POND SENSOR','水域探头',[7.45,2.45,8.25]],['AQUAPONICS PLC','温室控制器',[10.4,2.95,-9.4]]
];
export function updateFlow(mode:string,camera:T.Camera){
  const svg=document.getElementById('dataflow')!;
  if(mode!=='flow'){if(svg.style.display!=='none')svg.style.display='none';return;}
  svg.style.display='block';svg.setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);
  const project=(a:number[])=>{const v=point.fromArray(a).project(camera);return v.z>-1&&v.z<1?[(v.x*.5+.5)*innerWidth,(-v.y*.5+.5)*innerHeight]:null;};
  const lines=content.flowLinks.map(link=>{const a=project(link.a),b=project(link.b);return a&&b?`<line stroke="${link.type==='act'?'#ffd17c':'#96efcf'}" stroke-width="2" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`:'';});
  for(const [en,zh,pos] of anchors){const p=project(pos);if(p)lines.push(`<circle fill="#dcedbe" cx="${p[0]}" cy="${p[1]}" r="4"/><text fill="white" stroke="#183d2f" stroke-width="3" paint-order="stroke" font-size="12" x="${p[0]+8}" y="${p[1]-7}">${getLocale()==='zh'?zh:en}</text>`);}
  svg.innerHTML=lines.join('');
}
