export const feeder = { x:12.70, z:6.50, spout:[11.96,1.66,6.35] as const, target:[10.94,5.95] as const, portionGrams:12 };
export const feedingDuration = 12;

function launch(index:number) { return .35 + Math.floor(index/6)*.81 + (index%6)*.079; }
function duration(index:number) { return .76 + (index%4)*.041; }
function landing(index:number) {
  const radius=.20 + .31*((index*13)%29)/29, heading=index*2.399963;
  return [feeder.target[0]+Math.cos(heading)*radius,feeder.target[1]+Math.sin(heading)*radius] as const;
}
export function pelletFlight(index:number,age:number,out:{x:number;y:number;z:number}) {
  const t=(age-launch(index))/duration(index);
  if(t<0||t>1)return false;
  const [x,z]=landing(index);
  out.x=feeder.spout[0]+(x-feeder.spout[0])*t;out.z=feeder.spout[2]+(z-feeder.spout[2])*t;
  out.y=feeder.spout[1]+(1.30-feeder.spout[1])*t+1.30*t*(1.-t);return true;
}
/** Two representative impact rings. Remaining pellet impacts are visually smaller than their neighbours. */
export function feedImpact(age:number,track:number,out:{set(x:number,y:number,z:number):unknown}) {
  let start=-10,chosen=0;
  for(let i=track;i<30;i+=6){const impact=launch(i)+duration(i);if(impact<=age&&impact>start){start=impact;chosen=i;}}
  const elapsed=age-start;
  if(start<0||elapsed>1.1){out.set(0,0,-1);return;}
  const [x,z]=landing(chosen);out.set(x,z,elapsed);
}
export function feedingResponse(age:number,index:number) {
  if(age<.55||age>feedingDuration||index%3===2)return 0;
  const ease=(t:number)=>{const c=Math.min(1,Math.max(0,t));return c*c*(3-2*c);};
  return ease((age-.55-(index%4)*.23)/2.3)*(1.-ease((age-6.3)/5.1));
}
