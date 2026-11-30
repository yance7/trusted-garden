import * as T from 'three';
import content from './content.json';
const point=new T.Vector3();
const anchors=[[-1.85,1.7,4.25],[3,1.7,-10.9],[-3.55,.95,0],[7.45,2.45,8.25],[10.4,2.95,-9.4]];
export function updateFlow(mode:string,camera:T.Camera){
  const svg=document.getElementById('dataflow')!;
  if(mode!=='flow'){if(svg.style.display!=='none')svg.style.display='none';return;}
  svg.style.display='block';svg.setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`);
  const project=(a:number[])=>{const v=point.fromArray(a).project(camera);return v.z>-1&&v.z<1?[(v.x*.5+.5)*innerWidth,(-v.y*.5+.5)*innerHeight]:null;};
  const lines=content.flowLinks.map(link=>{const a=project(link.a),b=project(link.b);return a&&b?`<line stroke="${link.type==='act'?'#ffd17c':'#96efcf'}" stroke-width="2" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`:'';});
  for(const pos of anchors){const p=project(pos);if(p)lines.push(`<circle fill="#dcedbe" cx="${p[0]}" cy="${p[1]}" r="4"/>`);}
  svg.innerHTML=lines.join('');
}
