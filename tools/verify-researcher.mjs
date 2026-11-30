import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, launchOptions } from './browser.mjs';

const url=new URL(process.argv[2] || 'http://127.0.0.1:4175/');
const software=Boolean(process.env.SOFTWARE_RENDERING);
const out=process.env.EVIDENCE_DIR || 'evidence/researcher';
mkdirSync(out,{recursive:true});
url.searchParams.set('view','overview'); url.searchParams.set('lang','zh');
url.searchParams.set('quality',software?'performance':'high');
if(software) url.searchParams.set('textureBudgetMB','8');
const browser=await chromium.launch(launchOptions);
try{
  const page=await browser.newPage({viewport:software?{width:900,height:580}:{width:1440,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(software?120000:45000);
  const errors=[],downloads=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('download',d=>downloads.push(d.suggestedFilename()));
  const canvas=page.locator('#gl'), guide=page.locator('#guideToggle'), cameraButton=page.locator('#quickPerson');
  const state=()=>page.evaluate(()=>window.__garden.getState());
  const position=()=>page.evaluate(()=>window.__garden.stats().position);
  const pose=async(person)=>{
    await page.waitForFunction(p=>window.__garden.getState().walkMode && window.__garden.getState().person===p
      && window.__garden.stats().headVisible===(p==='third'),person);
    const {camera,position:feet}=await page.evaluate(()=>window.__garden.stats());
    const height=camera[1]-feet[1],radius=Math.hypot(camera[0]-feet[0],camera[2]-feet[2]);
    if(person==='first'){assert.ok(radius<.2);assert.ok(height>1.48&&height<1.78);}
    else assert.ok(radius>1.1,'the following camera must see the technician at this open location');
  };
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
  const pulse=async(key,changeView=false)=>{
    // Observe progress on rendered frames within the page. A busy software renderer
    // can stall the test client for seconds between successive key events.
    const start=await position();
    await page.keyboard.down(key);
    try{
      await page.waitForFunction(([x,,z])=>{const p=window.__garden.stats().position;return Math.hypot(p[0]-x,p[2]-z)>.22;},start);
      if(changeView){
        await pose('third');const pivot=await position();await page.keyboard.press('v');await pose('first');
        await page.waitForFunction(([x,,z])=>{const p=window.__garden.stats().position;return Math.hypot(p[0]-x,p[2]-z)>.22;},pivot);
      }
    }finally{await page.keyboard.up(key);}
    await page.waitForFunction(()=>window.__garden.stats().activity==='idle');
    const end=await position();return [end[0]-start[0],end[2]-start[2]];
  };
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.__garden?.ready,null,{timeout:180000});
  const parked=await position();
  await page.keyboard.press('w');assert.equal((await state()).walkMode,false);
  await page.locator('#enterBtn').click();
  assert.equal((await state()).walkMode,false);
  assert.equal(await page.locator('#labels,.hotspot,#labelSwitch,#dataflow text').count(),0);
  assert.ok(distance(parked,await position())<.02);
  if(!software)await page.screenshot({path:join(out,'overview.png')});
  await canvas.focus();
  const weather=(await state()).weather;
  const forward=await pulse('w',true);
  const reverse=await pulse('s'), left=await pulse('a'), right=await pulse('d');
  const cosine=(a,b)=>(a[0]*b[0]+a[1]*b[1])/(Math.hypot(...a)*Math.hypot(...b));
  assert.ok(cosine(forward,reverse)<-.84,'backwards should oppose forwards');
  assert.ok(cosine(left,right)<-.84,'strafe left and right should oppose');
  assert.ok(Math.abs(cosine(forward,left))<.5,'strafing should be lateral');
  assert.equal((await state()).weather,weather);assert.equal(await page.locator('#drawer').isVisible(),false);
  const stopped=await position();
  await page.keyboard.press('v');await pose('third');assert.ok(distance(stopped,await position())<.025);
  if(!software)await page.screenshot({path:join(out,'third-person.png')});
  await cameraButton.click();await pose('first');assert.ok(distance(stopped,await position())<.025);
  if(!software)await page.screenshot({path:join(out,'first-person.png')});
  await page.keyboard.press('g');assert.equal((await state()).walkMode,false);
  await guide.click();await page.keyboard.press('w');assert.equal((await state()).walkMode,false);
  await page.locator('#v8Third').click();await page.locator('#guideClose').click();await pose('third');
  await page.locator('#gardenLanguage').click();assert.equal(await page.locator('#cameraCaption').innerText(),'Third person');
  await canvas.focus();await page.keyboard.press('g');await cameraButton.click();await pose('third');
  await cameraButton.click();await pose('first');
  await page.evaluate(()=>window.__garden.useStation('control'));
  const atDesk=await position();await page.keyboard.press('d');await page.keyboard.press('v');
  assert.equal((await state()).person,'first');
  assert.ok(distance(atDesk,await position())<.03);
  assert.equal(await page.locator('#stationConsole').isVisible(),true);
  assert.deepEqual(downloads,[]);assert.deepEqual(errors,[]);
  const result={parked,stopped,forward,reverse,left,right,errors,downloads};
  writeFileSync(join(out,'researcher.json'),JSON.stringify(result,null,2));
  console.log('WASD from orbit, four movement directions, continuous perspective changes, HUD, input focus and localization passed.',JSON.stringify(result));
}finally{await browser.close();}
