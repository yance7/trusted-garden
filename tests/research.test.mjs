import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  appendResearch, decisionReady, eventComparison, eventText, farmReadings, mergeResearch, pondWindows, readResearch,
  researchOperations, researchProgress, stageDecision
} from '../src/research.ts';
import { nearbyStations, stations, stationHref } from '../src/stations.ts';

const at = '2026-01-01T03:00:00.000Z';
const record = (session,types) => types.reduce((s,type)=>appendResearch(s,type,at),session);
test('four independent reviews, a signed record and bounded operator choices survive a round trip', () => {
  const empty=readResearch(null);
  assert.equal(appendResearch(empty,'signoff',at),empty);
  assert.equal(appendResearch(empty,'irrigate',at),empty);
  let s=record(empty,['plot-A','plot-C','soil-profile','hold-water']);
  assert.deepEqual(researchProgress(s),{done:1,total:5});
  assert.deepEqual(researchOperations(s),{irrigating:false,aerating:false,circulating:false});
  assert.deepEqual(eventComparison(s.events.at(-1),'en'),{label:'Plot C water content at 10 cm',before:'18.2%',after:'18.2%'});
  s=appendResearch(s,'irrigate',at);
  assert.equal(appendResearch(s,'irrigate',at),s);
  assert.equal(appendResearch(s,'hold-water',at),s);
  assert.equal(stageDecision(s,'soil').type,'irrigate');
  s=record(s,['pond-quiet','pond-burst','aerate','loop-tank','loop-filter','loop-beds','loop-return','circulate','eye-high']);
  assert.deepEqual(farmReadings(s),{shallow:24.2,deep:22.7,oxygen:5.4,flow:3.2});
  assert.equal(appendResearch(s,'file-eye',at,'low'),s);
  s=appendResearch(s,'hold-eye',at,'high');
  assert.equal(stageDecision(s,'vision','high').sample,'high');
  s=appendResearch(s,'file-eye',at,'high');
  assert.deepEqual(eventComparison(s.events.at(-1),'en'),{label:'Image review',before:'Second review',after:'Filed'});
  assert.equal(decisionReady(s,'log'),true);
  s=appendResearch(s,'signoff',at);
  assert.deepEqual(researchProgress(s),{done:5,total:5});
  assert.deepEqual(readResearch(JSON.stringify(s)),s);
  assert.equal(appendResearch(s,'plot-B',at),s);
  assert.equal(new Set(s.events.map(e=>e.id)).size,s.events.length);
  for(const event of s.events) assert.notEqual(eventText(event,'en'),eventText(event,'zh'));
});
test('simultaneous observation and review writes converge across tabs, including a competing restart',()=>{
  const caseData=record(readResearch(null),['plot-A','plot-C','soil-profile']);
  const left=record(caseData,['plot-B','hold-water']), right=record(caseData,['pond-glare','irrigate']);
  const joined=mergeResearch(left,right);
  assert.deepEqual(joined,mergeResearch(right,left));
  assert.deepEqual(joined,mergeResearch(joined,left));
  assert.deepEqual(joined.events.slice(-2).map(e=>e.type),['hold-water','irrigate']);
  assert.equal(joined.events.length,7);
  assert.equal(researchOperations(joined).irrigating,true);
  const restarted={version:1,run:2,events:[]};
  assert.deepEqual(mergeResearch(joined,restarted),restarted);
  assert.deepEqual(mergeResearch(restarted,joined),restarted);
});
test('a damaged or edited local record cannot invent actions, samples or unsafe display names',()=>{
  assert.deepEqual(readResearch('{'),readResearch(null));
  assert.deepEqual(readResearch(JSON.stringify({version:1,run:7,events:[
    {type:'irrigate',at},{type:'__proto__',at},{type:'file-eye',sample:'constructor',at},
    {type:'plot-A',station:'<script>',id:'ignored',at},{type:'plot-C',at:'bad date'}
  ]})),{version:1,run:7,events:[{id:'7/plot-A',type:'plot-A',at,station:'crop'}]});
});
test('the seven instrument screens match the actual GLB inventory and face the viewer',()=>{
  const inventory=JSON.parse(readFileSync(new URL('../public/assets/inventory.json',import.meta.url),'utf8'));
  assert.equal(new Set(stations.map(s=>s.object)).size,7);
  for(const station of stations) {
    const object=inventory.sourceObjects.find(o=>o.name===station.object);
    assert.ok(object,station.object);
    if (station.object.startsWith('Compute_WallDisplay')) {
      const plate=inventory.sourceObjects.find(o=>o.name==='V06_VideoWall_Backplate').bounds;
      assert.ok(station.position[2]<plate.lo[2] && station.position[2]>plate.lo[2]-.02);
      assert.ok(station.position[0]-object.bounds.size[0]/2>plate.lo[0] && station.position[0]+object.bounds.size[0]/2<plate.hi[0]);
    } else if(station.id==='control') {
      const post=inventory.sourceObjects.find(o=>o.name==='Control_Post_4.0');
      assert.ok(station.position[2]<post.bounds.lo[2]);
      assert.ok(Math.abs(object.bounds.center[0]-station.position[0])<.01);
    } else assert.ok(object.bounds.center.every((value,index)=>Math.abs(value-station.position[index])<.01));
    assert.ok(station.eye[2]<object.bounds.lo[2]-.5);
    assert.match(stationHref(station.id),new RegExp('station='+station.id));
  }
  assert.equal(nearbyStations({x:6,z:6})[0],'pond');
  assert.equal(nearbyStations({x:-5,z:0})[0],'crop');
  assert.deepEqual(nearbyStations({x:20,z:16}),[]);
});
test('published CC BY sample and original V1 output digests match every local WebP',()=>{
  const dir=new URL('../public/research/',import.meta.url);
  const data=JSON.parse(readFileSync(new URL('provenance.json',dir),'utf8'));
  assert.equal(data.doi,'10.17632/67nmx3mhwh.2');
  assert.equal(data.license,'CC BY 4.0');
  assert.equal(data.weightsSha256,'4d3692bd9088dc6415fa8f637d97282b831bda711fc15a010f4ffbd976620edb');
  assert.equal(data.samples.length,3);
  for(const s of data.samples) {
    assert.equal(data.classOrder[s.probabilities.indexOf(Math.max(...s.probabilities))],s.predictedClass);
    assert.equal(s.archiveMember,`Multistage Fish Eye Dataset/${s.referenceClass}/1.png`);
    assert.ok(Math.abs(s.probabilities.reduce((a,b)=>a+b)-1)<1e-6);
    for(const field of ['photo','overlay']) {
      const bytes=readFileSync(new URL(s[field],dir));
      assert.equal(bytes.toString('ascii',8,12),'WEBP');
      assert.equal(createHash('sha256').update(bytes).digest('hex'),s[field+'Sha256']);
    }
  }
  for(const clip of pondWindows) {
    const bytes=readFileSync(new URL(`pond-${clip.key}.wav`,dir));
    assert.equal(bytes.toString('ascii',8,12),'WAVE');
    assert.equal(bytes.readUInt32LE(40)/bytes.readUInt32LE(28),2);
    const rate=bytes.readUInt32LE(24);
    function energy(start) {
      let sum=0;
      const samples=Math.round(.04*rate), first=Math.round(start*rate);
      for(let offset=0;offset<samples;offset++) sum+=bytes.readInt16LE(44+(first+offset)*2)**2;
      return sum/samples;
    }
    for(const onset of clip.splashes) assert.ok(energy(onset-clip.from+.012)>energy(onset-clip.from-.055)*8,`audible pulse at ${onset}s`);
  }
});
