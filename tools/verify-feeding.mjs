import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { PerspectiveCamera,Vector3 } from 'three';
import { fieldPhotos } from '../src/field-photos.ts';
import { chromium, launchOptions } from './browser.mjs';

const url=new URL(process.argv[2] || 'http://127.0.0.1:4173/');
const out=process.env.EVIDENCE_DIR || 'evidence/feeding', photo=process.argv.includes('--4k');
const behaviorOnly=process.argv.includes('--behavior-only'),publish=process.argv.includes('--guide-images');
if(publish&&(!photo||behaviorOnly))throw Error('Use --4k with --guide-images.');
url.searchParams.set('lang','zh');url.searchParams.set('photo','services');url.searchParams.set('quality',photo?'photo':'performance');
if(!photo)url.searchParams.set('textureBudgetMB','8');
const browser=await chromium.launch(launchOptions);mkdirSync(out,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:photo?1920:behaviorOnly?900:1280,height:photo?1080:behaviorOnly?620:800},acceptDownloads:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(90000);
  const errors=[],shots=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{ if(/(?:Shader Error|VALIDATE_STATUS|BufferGeometryUtils.*error)/i.test(m.text()))errors.push(m.text()); });
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.__garden?.ready,null,{timeout:180000});await page.click('#enterBtn');
  await page.waitForFunction(()=>['complete','compatible','budget','retry'].includes(window.__garden.stats().textureDelivery.status),null,{timeout:220000});
  const consoleView=page.locator('#stationConsole'),select=consoleView.locator('[data-instrument]');
  const record=type=>consoleView.locator(`[data-record="${type}"]`).click();
  const goPond=()=>page.evaluate(()=>window.__garden.useStation('pond'));
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('trusted-garden:research:v1')));
  async function shot(id){
    if(behaviorOnly)return;
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:90000}),page.evaluate(()=>document.getElementById('v7Shot').click())]);
    const path=join(out,id+'.png');await file.saveAs(path);const {width,height}=await sharp(path).metadata();
    assert.equal(width,photo?3840:1280);assert.equal(height,photo?2160:800);shots.push(id);
    if(publish&&(id==='covered-services'||id==='feeder-dosing')){
      const file=id==='covered-services'?'services':'feeder';
      await sharp(path).resize({width:1280}).webp({quality:88}).toFile(join('public/field-guide',file+'.webp'));
      if(id==='feeder-dosing')await sharp(path).webp({quality:92}).toFile('docs/verification/pond-feeder-4k.webp');
    }
  }
  const arrival=await page.evaluate(()=>({eye:window.__garden.stats().camera,view:window.__garden.getState().view}));
  assert.equal(arrival.view,'field');assert.ok(Math.hypot(...arrival.eye.map((v,i)=>v-fieldPhotos.services.eye[i]))<.02);
  await page.evaluate(()=>window.__garden.measureFrames(3));await shot('covered-services');
  await page.evaluate(()=>window.__garden.photograph('feeder'));await page.evaluate(()=>window.__garden.measureFrames(3));await shot('feeder-held');
  const frame=fieldPhotos.feeder,box=await page.locator('#gl').boundingBox();
  const camera=new PerspectiveCamera(48,box.width/box.height,.055,460);camera.position.fromArray(frame.eye);camera.lookAt(new Vector3(...frame.target));camera.updateMatrixWorld();
  const panel=new Vector3(12.70,1.59,6.781).project(camera);
  await page.mouse.click(box.x+(1+panel.x)*box.width/2,box.y+(1-panel.y)*box.height/2);
  await consoleView.waitFor({state:'visible'});assert.equal(await select.inputValue(),'pond');
  assert.equal(await consoleView.locator('[data-record="feed-pulse"]').isDisabled(),true);
  await record('pond-quiet');await consoleView.locator('[data-clip="1"]').click();await record('pond-burst');await record('aerate');
  assert.equal(await consoleView.locator('[data-record="feed-pulse"]').isEnabled(),true);
  // Observe the short delivery from the click itself on software-rendered runners.
  // A later CDP poll can arrive after the entire dose when the GPU is saturated.
  if(behaviorOnly)await consoleView.evaluate(dialog=>dialog.addEventListener('click',()=>{
    const s=window.__garden.stats();window.__feedDispatch={age:s.feedingAge,eye:s.camera};
  },{once:true}));
  await record('feed-pulse');await consoleView.waitFor({state:'hidden'});
  if(!behaviorOnly)await page.waitForFunction(()=>{const age=window.__garden.stats().feedingAge;return age>.55&&age<5.2;},null,{polling:30});
  const activity=behaviorOnly?await page.evaluate(()=>window.__feedDispatch):await page.evaluate(()=>({age:window.__garden.stats().feedingAge,eye:window.__garden.stats().camera}));
  assert.ok(activity.age>=0&&activity.age<12);assert.ok(Math.abs(activity.eye[0]-13.55)<.12);await shot('feeder-dosing');
  const first=await stored();assert.equal(first.events.filter(e=>e.type==='feed-pulse').length,1);
  await goPond();await consoleView.locator('[data-watch-feed]').click();await consoleView.waitFor({state:'hidden'});
  assert.equal((await stored()).events.length,first.events.length);
  if(!behaviorOnly)await page.waitForFunction(()=>window.__garden.stats().feedingAge>3.4,null,{polling:40});await shot('feeding-school');
  await goPond();await consoleView.locator('[data-language]').click();assert.ok((await consoleView.textContent()).includes('12 g logged'));
  await select.selectOption('log');assert.ok((await consoleView.textContent()).includes('Dispensed one simulated 12 g test portion'));
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__garden?.ready,null,{timeout:180000});await page.click('#enterBtn');
  assert.deepEqual((await stored()).events,first.events);assert.deepEqual(errors,[]);
  writeFileSync(join(out,'verified.json'),JSON.stringify({shots,activity,events:first.events.map(e=>e.type),errors},null,2));
  console.log('Low-oxygen hold, metered delivery, fish response, replay without redosing, bilingual log and persistence passed.');
}finally{await browser.close();}
