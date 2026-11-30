import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const target = process.argv[2] || 'http://127.0.0.1:4173/';
const out = process.env.EVIDENCE_DIR || 'evidence'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launchOptions);
try {
  const software = !!process.env.SOFTWARE_RENDERING;
  const viewport = software ? {width:960,height:540} : {width:1440,height:900};
  const context = await browser.newContext({ viewport, deviceScaleFactor:software ? .75 : 1, reducedMotion:software ? 'reduce' : 'no-preference', acceptDownloads:true });
  if(software)context.setDefaultTimeout(90000);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const address=new URL(target.startsWith('http') ? target : pathToFileURL(target).href);
  if(software){address.searchParams.set('quality','performance');address.searchParams.set('textureBudgetMB','8');}
  await page.goto(address.href, { timeout: 180000, waitUntil: 'load' });
  await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 120000 });
  await page.click('#enterBtn');
  await page.click('#guideToggle');
  await page.waitForTimeout(1200);
  const state = () => page.evaluate(() => window.__garden.getState());
  const steps = [];
  for (const view of ['overview', 'entrance', 'compute', 'field', 'pond', 'aqua', 'control', 'north']) {
    await page.click(`[data-view="${view}"]`);
    assert.equal((await state()).view, view);
    if (process.env.CAPTURE_ALL) { await page.waitForTimeout(2200); await page.screenshot({ path: `${out}/${view}.png` }); }
  }
  steps.push('eight views');
  for (const weather of ['clear', 'cloud', 'rain', 'storm', 'heat', 'wind', 'fog']) { await page.click(`[data-w="${weather}"]`); assert.equal((await state()).weather, weather); }
  steps.push('seven weather states');
  await page.click('[data-w="clear"]');
  for (const quality of ['performance', 'high', 'photo']) { await page.click(`#quality-${quality}`); assert.equal((await state()).quality, quality); }
  await page.waitForFunction(()=>window.__garden.stats().canvas[0]>innerWidth);steps.push('Photo HD increases actual render resolution');
  await page.click('#quality-high'); steps.push('quality modes');
  await page.click('#dataBtn');
  for(const layer of ['sensors','robotics','compute','network','actuators','irrigation','waterloop']){
    await page.click(`[data-layer="${layer}"]`);assert.equal((await state()).layers[layer],false);
  }
  await page.click('#dataBtn');await page.click('#quality-performance');
  assert.equal((await state()).layers.sensors,false);
  await page.click('#quality-high');await page.click('#dataBtn');
  for(const layer of ['sensors','robotics','compute','network','actuators','irrigation','waterloop'])await page.click(`[data-layer="${layer}"]`);
  for(const scenario of ['drought','oxygen','nutrient','normal']){await page.click(`[data-s="${scenario}"]`);assert.equal((await state()).scenario,scenario);}
  await page.click('#dataBtn');steps.push('layers, scenarios, drawer and quality persistence');
  for(const [key,file] of [['architecture','architecture.html'],['story','story.html'],['design','design.html']])assert.ok((await page.locator(`#siteNav [data-page-link="${key}"]`).getAttribute('href')).includes(file));
  steps.push('three independent explanatory page links');
  await page.click('#tourBtn');assert.equal((await state()).tour,true);await page.click('#nextTour');await page.click('#tourBtn');assert.equal((await state()).tour,false);steps.push('guided tour');
  await page.locator('#v7Tod').fill('75');await page.locator('#v7Tod').dispatchEvent('input');assert.equal((await state()).time,.75);
  await page.locator('#daySlider').fill('20');await page.locator('#daySlider').dispatchEvent('input');assert.equal((await state()).day,20);
  await page.locator('#daySlider').fill('46');await page.locator('#daySlider').dispatchEvent('input');
  await page.locator('#v7Tod').fill('44');await page.locator('#v7Tod').dispatchEvent('input');steps.push('time and growth');
  await page.click('#v7Photo');assert.equal((await state()).photo,true);await page.click('#v7ExitPhoto');assert.equal((await state()).photo,false);steps.push('photo mode');
  const downloadPromise=page.waitForEvent('download');await page.click('#v7Shot');const download=await downloadPromise;assert.match(download.suggestedFilename(),/\.png$/);await download.saveAs(`${out}/snapshot.png`);steps.push('actual PNG snapshot download');
  await page.click('#v8Walk'); assert.equal((await state()).walkMode, true);
  await page.click('#v8Third'); await page.click('#guideClose');
  const before = await state();
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(([x,,z])=>{
      const position=window.__garden.getState().position;
      return Math.hypot(position[0]-x,position[2]-z)>.1;
    },before.position,{timeout:60000});
  } finally { await page.keyboard.up('w'); }
  assert.equal((await state()).weather, before.weather);
  const afterMove=await state();assert.ok(Math.hypot(afterMove.position[0]-before.position[0],afterMove.position[2]-before.position[2])>.1);
  await page.keyboard.press('v'); assert.equal((await state()).person, 'first');
  await page.waitForFunction(()=>window.__garden.stats().headVisible===false);
  assert.equal((await page.evaluate(() => window.__garden.stats())).headVisible, false);
  await page.keyboard.press('g'); assert.equal((await state()).walkMode, false); steps.push('walk and first-person shortcut priority');
  await page.click('#guideToggle'); await page.click('[data-view="overview"]'); await page.click('#guideClose'); await page.waitForTimeout(1600);
  await page.screenshot({ path: `${out}/hd-overview.png` });
  const stats = await page.evaluate(() => window.__garden.stats());
  assert.ok(stats.triangles > 0); assert.ok(stats.meshes > 0); assert.deepEqual(errors, []);
  const failPage=await context.newPage();await failPage.route('**/assets/manifest.json',route=>route.fulfill({status:503,body:'unavailable'}));
  await failPage.goto(address.href);await failPage.waitForSelector('#hdRetry');assert.match(await failPage.locator('#hdLoadError').innerText(),/503/);await failPage.unroute('**/assets/manifest.json');await failPage.click('#hdRetry');await failPage.waitForFunction(()=>window.__garden?.ready,null,{timeout:120000});await failPage.close();steps.push('asset failure and retry');
  writeFileSync(`${out}/browser.json`, JSON.stringify({ target, steps, stats, errors }, null, 2));
  console.log(JSON.stringify({ steps, stats, errors }));
  await context.close();
} finally { await browser.close(); }
