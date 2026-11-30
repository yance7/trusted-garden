import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { chromium, launchOptions } from './browser.mjs';
import { stations } from '../src/stations.ts';

const target = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.env.EVIDENCE_DIR || 'evidence/stations';
const software=!!process.env.SOFTWARE_RENDERING;
const screenOnly=process.argv.includes('--screens-only'), workflowOnly=process.argv.includes('--workflow-only');
const requestedScreens = screenOnly ? process.argv.slice(process.argv.indexOf('--screens-only') + 1) : [];
const physicalStations = requestedScreens.length ? stations.filter(station => requestedScreens.includes(station.id)) : stations;
if (requestedScreens.length) assert.equal(physicalStations.length, requestedScreens.length, 'Expected known, unique screen IDs');
mkdirSync(out, { recursive:true });
const browser = await chromium.launch(launchOptions);
try {
  const context = await browser.newContext({viewport:{width:1152,height:790}, deviceScaleFactor:process.env.SOFTWARE_RENDERING ? .75 : 1, reducedMotion:'reduce'});
  const page = await context.newPage(), errors=[], checks=[];
  page.setDefaultTimeout(process.env.SOFTWARE_RENDERING?90000:16000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(names => {
    // Observe the actual CanvasTexture sources painted by the running 3D scene.
    const paint = CanvasRenderingContext2D.prototype.fillText;
    window.__displayCanvases = {};
    CanvasRenderingContext2D.prototype.fillText = function(label,...args) {
      if (Object.hasOwn(names,label)) { this.__instrument = names[label];window.__displayCanvases[this.__instrument]=this.canvas; }
      const result=paint.call(this,label,...args);
      // Test-only marks identify this actual material through all opaque meshes
      // and the renderer's final color transform. The clean view is then restored.
      if(this.__instrument && window.__screenProbe?.id===this.__instrument && args[1]===(this.__instrument==='log'?429:349)) {
        const probe=window.__screenProbe;
        if (probe.visible) {
          this.save();this.resetTransform();this.fillStyle='#ff00ff';
          for(const [x,y] of [[.13,.16],[.87,.16],[.5,.5],[.13,.84],[.87,.84]]) this.fillRect((x-.02)*this.canvas.width,(y-.025)*this.canvas.height,.04*this.canvas.width,.05*this.canvas.height);
          this.restore();
        }
        probe.painted=true;
      }
      return result;
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function(...args) {
      if (this.currentSrc.includes('/research/pond-') || this.src.includes('/research/pond-')) {
        window.__lastPondAudio=this;window.__observePondAudio?.(this);
      }
      return play.apply(this,args);
    };
  },Object.fromEntries(stations.flatMap(s=>Object.values(s.title).map(t=>[t,s.id]))));
  const tap=locator=>locator.click({force:software});
  const ready=()=>page.waitForFunction(()=>window.__garden?.ready,null,{timeout:120000});
  const url = new URL('index.html',target); url.searchParams.set('quality','performance');url.searchParams.set('textureBudgetMB','8');url.searchParams.set('lang','en');
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});await ready();
  const dialog=page.locator('#stationConsole');
  await page.keyboard.press('e');assert.equal(await dialog.isVisible(),false);
  const switchTo=id=>dialog.locator('[data-instrument]').selectOption(id);
  const click=target=>tap(dialog.locator(target));
  const record=type=>click(`[data-record="${type}"]`);
  const log=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('trusted-garden:research:v1')));
  const ops=()=>page.evaluate(()=>window.__garden.stats().operations);
  await tap(page.locator('#inspectEntry'));
  await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.locator('h2').textContent(),'Inspection desk');
  for(const station of stations) {
    await switchTo(station.id);
    assert.equal(await dialog.locator('h2').textContent(),station.title.en);
  }
  await page.waitForFunction(()=>Object.keys(window.__displayCanvases).length===7);
  const surfaces=await page.evaluate(async()=>{
    const items=[];
    for(const [id,canvas] of Object.entries(window.__displayCanvases)) {
      const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      const hash=await crypto.subtle.digest('SHA-256',pixels);
      items.push({id,width:canvas.width,height:canvas.height,hash:[...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('')});
    }
    return items;
  });
  assert.equal(new Set(surfaces.map(s=>s.hash)).size,7);
  checks.push('seven distinct instrument consoles and independently painted device textures');
  const physical=[], physicalFailures=[];
  for(const station of workflowOnly?[]:physicalStations) {
    await switchTo(station.id);await click('[data-close]');await dialog.waitFor({state:'hidden'});
    // The authored first-person inspection camera holds steady throughout the touch gesture.
    await page.evaluate(()=>window.__garden.measureFrames(1));
    if(software)console.log('Inspecting screen',station.id);
    const scene=page.locator('#gl'), box=await scene.boundingBox();
    async function changeProbe(visible) {
      await page.evaluate(({id,visible})=>{
        window.__screenProbe={id,visible,painted:false};
        const slider=document.querySelector('#daySlider');
        slider.value=String(Number(slider.value)===46?47:46);slider.dispatchEvent(new Event('input',{bubbles:true}));
      },{id:station.id,visible});
      await page.waitForFunction(()=>window.__screenProbe.painted);
    }
    await changeProbe(true);
    async function capturePixels(){
      if(!software)return page.screenshot();
      // The farm's PNG reads the final WebGL buffer; it also works on headless software display servers.
      const [download]=await Promise.all([page.waitForEvent('download',{timeout:180000}),
        page.evaluate(()=>document.getElementById('v7Shot').click())]);
      const stream=await download.createReadStream(),parts=[];
      for await(const part of stream)parts.push(part);
      return Buffer.concat(parts);
    }
    const {data,info}=await sharp(await capturePixels()).removeAlpha().raw().toBuffer({resolveWithObject:true});
    // Save the raw visibility probe for the CI artifact without asking its display server to composite another frame.
    if(software)await sharp(data,{raw:{width:info.width,height:info.height,channels:info.channels}}).png().toFile(join(out,`device-${station.id}-probe.png`));
    const mask=new Uint8Array(info.width*info.height);
    for(let i=0;i<mask.length;i++){
      const r=data[i*3],g=data[i*3+1],b=data[i*3+2];
      if(r>150 && b>140 && g<110 && Math.min(r,b)-g>80)mask[i]=1;
    }
    let marks=0;
    for(let i=0;i<mask.length;i++){
      if(!mask[i])continue;
      const stack=[i];let size=0;mask[i]=0;
      while(stack.length){
        const p=stack.pop();size++;
        for(const n of [p-1,p+1,p-info.width,p+info.width]) if(mask[n]){mask[n]=0;stack.push(n);}
      }
      if(size>=6)marks++;
    }
    await changeProbe(false);
    if(!software)await page.screenshot({path:join(out,`device-${station.id}.png`)});
    if (marks<4) physicalFailures.push(`${station.id} has only ${marks}/5 visible instrument marks`);
    const camera=await page.evaluate(()=>window.__garden.stats().camera);
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    const visible=await dialog.waitFor({state:'visible',timeout:process.env.SOFTWARE_RENDERING?45000:2500}).then(()=>true,()=>false);
    const picked=visible ? await dialog.locator('[data-instrument]').inputValue() : null;
    if (picked!==station.id) physicalFailures.push(`${station.id} center picked ${picked ?? 'nothing'}`);
    if (!visible) await page.evaluate(()=>window.__garden.useStation('control'));
    physical.push({id:station.id,visibleMarks:marks,picked,camera});
    if(software)console.log('Visible marks and pointer selection',station.id,marks,picked);
  }
  if(!workflowOnly)checks.push('each in-world screen can be opened from its actual on-screen pixels');
  assert.deepEqual(physicalFailures,[]);
  if(screenOnly){
    assert.deepEqual(errors,[]);
    writeFileSync(join(out,'results.json'),JSON.stringify({checks,surfaces,physical,errors},null,2));
    await context.close();
  } else {
  await switchTo('soil');
  assert.equal(await dialog.locator('[data-record="irrigate"]').isDisabled(),true);
  await click('[data-go="crop"]');await record('plot-A');
  await click('[data-plot="B"]');await record('plot-B');
  await click('[data-plot="C"]');await record('plot-C');
  await click('[data-go="soil"]');await record('soil-profile');await record('hold-water');
  assert.deepEqual(await ops(),{irrigating:false,aerating:false,circulating:false});
  await record('irrigate');assert.equal((await ops()).irrigating,true);
  assert.match(await dialog.locator('.sc-result').textContent(),/18.2% → 24.2%/);
  await switchTo('crop');assert.match(await dialog.locator('tbody tr').last().innerText(),/24.2%/);
  checks.push('protected field valve, three treatment samples, deferred then bounded irrigation, downstream readings');

  await switchTo('pond');await click('[data-close]');
  if(await page.locator('#quickSound').getAttribute('aria-pressed')==='true') await tap(page.locator('#quickSound'));
  await page.evaluate(()=>window.__garden.useStation('pond'));
  // Exercise sound preferences from the media element's actual playing event.
  // It starts muted, so the test does not depend on a silent output clock advancing.
  await page.evaluate(()=>{
    window.__cueTrace=[];
    window.__observePondAudio=audio=>{
      delete window.__observePondAudio;
      for(const type of ['loadedmetadata','playing','pause','timeupdate','ended','error']){
        audio.addEventListener(type,()=>window.__cueTrace.push([type,audio.currentTime,audio.readyState,audio.error?.message]));
      }
      window.__cueTrace.push(['play',audio.src,audio.muted,document.hidden]);
      function sample(){
        const duration=audio.duration, initiallyMuted=audio.muted, started=!audio.paused;
        const slider=document.querySelector('#soundVolume');slider.value='31';slider.dispatchEvent(new Event('input',{bubbles:true}));
        document.querySelector('#quickSound').click();
        const muted=audio.muted, volume=audio.volume;
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));const paused=audio.paused;
        delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
        window.__playedPondCue={duration,initiallyMuted,muted,volume,paused,started};
      }
      audio.addEventListener('playing',sample,{once:true});
    };
  });
  await click('[data-play]');
  try{
    await page.waitForFunction(()=>!!window.__playedPondCue,null,{polling:25});
  }catch(error){
    console.error('Pond audio events',await page.evaluate(()=>({trace:window.__cueTrace,paused:window.__lastPondAudio?.paused,muted:window.__lastPondAudio?.muted,notice:document.querySelector('.sc-announcement')?.textContent})));
    throw error;
  }
  const cue=await page.evaluate(()=>window.__playedPondCue);
  assert.deepEqual(cue,{duration:2,initiallyMuted:true,muted:false,volume:.31,paused:true,started:true});
  await record('pond-quiet');await click('[data-clip="1"]');await record('pond-burst');
  await record('aerate');assert.equal((await ops()).aerating,true);
  assert.match(await dialog.locator('.sc-result').textContent(),/4.1 mg\/L → 5.4 mg\/L/);
  checks.push('actual two-second pond audio, paired windows, human-approved oxygen change');

  await click('[data-go="aquaponics"]');
  for(const [index,key] of ['tank','filter','beds','return'].entries()) {
    await click(`[data-node="${index}"]`);await record(`loop-${key}`);
  }
  await record('circulate');assert.equal((await ops()).circulating,true);
  assert.match(await dialog.locator('.sc-result').textContent(),/1.8 L\/min → 3.2 L\/min/);
  checks.push('four-stage recirculation tracing and pump state');

  await click('[data-go="vision"]');
  for(const sample of ['high','fresh','low']) {
    await click(`[data-sample="${sample}"]`);
    await page.waitForFunction(()=>[...document.querySelectorAll('#stationConsole .sc-comparison img')].filter(i=>i.complete&&i.naturalWidth===224).length===2);
    assert.ok((await dialog.locator('.sc-heat').getAttribute('src')).endsWith(`${sample}-gradcam.webp`));
    const range=dialog.locator('[data-split]');await range.focus();await page.keyboard.press('End');
    assert.equal(await range.inputValue(),'100');await page.keyboard.press('Home');assert.equal(await range.inputValue(),'0');
    await range.fill('50');await record(`eye-${sample}`);
  }
  await record('hold-eye');
  await click('[data-language]');assert.equal(await dialog.locator('h2').textContent(),'鱼眼图像评估');
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  await page.setViewportSize({width:390,height:780});
  assert.ok(await dialog.evaluate(el=>el.getBoundingClientRect().width<=innerWidth && el.scrollWidth<=el.clientWidth+1));
  if(!software)await dialog.screenshot({path:join(out,'vision-mobile-zh.png')});
  await click('[data-language]');await page.setViewportSize({width:1152,height:790});
  await record('file-eye');if(!software)await dialog.screenshot({path:join(out,'vision-en.png')});
  checks.push('three genuine photographs and overlays, keyboard comparison, mobile layout, language switch, per-sample review');

  await click('[data-go="log"]');await record('signoff');
  const saved=await log();assert.equal(saved.events.at(-1).type,'signoff');
  const notesUrl=new URL(await dialog.locator('.sc-log-actions a').getAttribute('href'),page.url());
  assert.equal(notesUrl.searchParams.get('station'),'log');assert.equal(notesUrl.searchParams.get('lang'),'en');
  const notes=await context.newPage();await notes.goto(notesUrl.href);
  assert.equal(await notes.locator('#sessionNotes li').count(),saved.events.length);
  const changed=await notes.locator('#sessionNotes .record-change').allTextContents();
  assert.ok(changed.some(line=>line.includes('Before 18.2% → After 24.2%')));
  assert.ok(changed.some(line=>line.includes('Before 4.1 mg/L → After 5.4 mg/L')));
  assert.ok(changed.some(line=>line.includes('Before 1.8 L/min → After 3.2 L/min')));
  assert.ok(changed.some(line=>line.includes('Before Second review → After Filed')));
  await notes.locator('#gardenLanguage').click();
  assert.ok((await notes.locator('#sessionNotes').textContent()).includes('操作前'));
  if(!software)await notes.screenshot({path:join(out,'notes-zh.png')});
  await page.bringToFront();await page.reload({waitUntil:'domcontentloaded',timeout:180000});await ready();await tap(page.locator('#inspectEntry'));
  await dialog.waitFor({state:'visible'});await switchTo('log');
  assert.deepEqual((await log()).events,saved.events);
  assert.deepEqual(await ops(),{irrigating:true,aerating:true,circulating:true});
  await click('[data-close]');await dialog.waitFor({state:'hidden'});
  await page.locator('[data-near-open]').waitFor({state:'visible'});
  await tap(page.locator('[data-near-open]'));await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.locator('[data-instrument]').inputValue(),'log');
  await switchTo('pond');await click('[data-close]');await dialog.waitFor({state:'hidden'});
  const nearSelect=page.locator('[data-near-select]');await nearSelect.waitFor({state:'visible'});
  await nearSelect.selectOption('control');await nearSelect.focus();
  await page.keyboard.press('e');assert.equal(await dialog.isVisible(),false);
  await page.locator('#gl').focus();await page.keyboard.press('Shift+e');
  assert.equal(await dialog.isVisible(),false);
  await tap(page.locator('#guideToggle'));await page.keyboard.press('e');assert.equal(await dialog.isVisible(),false);
  await tap(page.locator('#guideClose'));await nearSelect.waitFor({state:'visible'});await nearSelect.selectOption('control');
  const standing=await page.evaluate(()=>window.__garden.stats().position);
  await page.locator('#gl').focus();await page.keyboard.press('e');await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.locator('[data-instrument]').inputValue(),'control');
  assert.equal(new URL(page.url()).searchParams.get('station'),'control');
  const after=await page.evaluate(()=>window.__garden.stats().position);assert.ok(Math.hypot(after[0]-standing[0],after[2]-standing[2])<.03);
  await switchTo('log');
  checks.push('signed audit in both field-note languages, reload persistence, walk-up screen interaction');
  checks.push('keyboard E operates the chosen nearby device in place, updates its URL and respects forms, modifiers, the guide and entry');
  await click('[data-reset]');await click('[data-cancel]');assert.deepEqual((await log()).events,saved.events);
  await click('[data-reset]');await click('[data-confirm]');
  assert.equal((await log()).run,saved.run+1);assert.deepEqual((await log()).events,[]);
  assert.deepEqual(await ops(),{irrigating:false,aerating:false,circulating:false});
  await notes.waitForFunction(()=>!document.querySelector('#sessionNotes li'));
  checks.push('new inspection returns to the common baseline and updates open field notes');
  assert.deepEqual(errors,[]);
  const result={target,checks,surfaces,physical,physicalFailures,entryCount:saved.events.length,errors};
  writeFileSync(join(out,'results.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));await context.close();
  }
} finally { await browser.close(); }
