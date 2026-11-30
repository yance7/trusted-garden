import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { feedImpact, feeder, feedingDuration, feedingResponse, pelletFlight } from '../src/feeding.ts';
import { swimFish,pond } from '../src/ripple.ts';
import { appendResearch, eventComparison, mergeResearch, readResearch } from '../src/research.ts';

test('a feeder dose obeys the oxygen interlock and survives reload and equal-timestamp merges',()=>{
  const at='2026-11-30T05:30:00Z',start=readResearch(null);
  assert.equal(appendResearch(start,'feed-pulse',at),start);
  const ready=['pond-quiet','pond-burst','aerate'].reduce((s,type)=>appendResearch(s,type,at),start);
  const fed=appendResearch(ready,'feed-pulse',at);
  assert.equal(appendResearch(fed,'feed-pulse',at),fed);
  assert.equal(fed.events.at(-1).station,'pond');
  assert.equal(eventComparison(fed.events.at(-1),'zh').after,'12 g');
  assert.deepEqual(readResearch(JSON.stringify(fed)),fed);
  const merged=mergeResearch(ready,fed);
  assert.deepEqual(merged.events.slice(-2).map(e=>e.type),['aerate','feed-pulse']);
  assert.deepEqual(new Set(merged.events.map(e=>e.id)),new Set(fed.events.map(e=>e.id)));
});

test('all pellets land inside the pond; the first impact follows its flight, and the school disperses',()=>{
  const p={x:0,y:0,z:0},hit={set(x,y,z){Object.assign(this,{x,y,z});}};
  for(let i=0;i<30;i++){
    let count=0;
    for(let t=0;t<5.4;t+=.011)if(pelletFlight(i,t,p)){
      if(count===0)assert.ok(Math.hypot(p.x-feeder.spout[0],p.z-feeder.spout[2])<.035);
      assert.ok(p.y>=pond.level-.001);count++;
    }
    assert.ok(count>60);assert.ok(Math.hypot(p.x-pond.x,p.z-pond.z)<pond.radius);
  }
  feedImpact(0,0,hit);assert.equal(hit.z,-1);feedImpact(1.2,0,hit);assert.ok(hit.z>=0&&hit.z<.2);
  feedImpact(7,0,hit);assert.equal(hit.z,-1);
  assert.equal(feedingResponse(4,2),0);assert.equal(feedingResponse(13,0),0);
  const fish=()=>({x:0,y:0,z:0,heading:0,wake:0});
  const calm=swimFish(0,12,fish()),feeding=swimFish(0,12,fish(),4);
  assert.ok(Math.hypot(feeding.x-feeder.target[0],feeding.z-feeder.target[1])<.91);
  assert.ok(feeding.y>calm.y);assert.deepEqual(swimFish(0,12,fish(),feedingDuration+1),calm);
});

test('the six original conduits and diagonal water main are replaced while probe wiring and the feeder collider remain',()=>{
  const stock=JSON.parse(readFileSync('public/assets/inventory.json'));
  const ducts=stock.sourceObjects.filter(o=>/^Network_Conduit_\d+$/.test(o.name));assert.equal(ducts.length,6);
  assert.ok(ducts.every(o=>o.outputTriangles===0&&o.method==='superseded-by-sealed-service-routes'));
  assert.equal(stock.sourceObjects.find(o=>o.name==='Irrigation_To_Manifold').outputTriangles,0);
  assert.equal(stock.sourceObjects.find(o=>o.name==='Pond_Buoy').method,'superseded-by-water-monitoring-float');
  for(const name of ['Sensor_Pond_ProbeCable','Sensor_Pond_DO_Probe','V06_PondProbe_2'])
    assert.ok(stock.sourceObjects.find(o=>o.name===name).outputTriangles>0);
  assert.ok(stock.collisions.some(c=>c.name==='Pond_Feeder_Post'));
});
