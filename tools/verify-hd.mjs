import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
const target = process.argv[2] || 'http://127.0.0.1:4173/';
const out = process.env.EVIDENCE_DIR || 'evidence'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launchOptions);
try {
  const software = !!process.env.SOFTWARE_RENDERING;
  const viewport = software ? {width:960,height:540} : {width:1440,height:900};
  const context = await browser.newContext({ viewport, deviceScaleFactor:software ? .75 : 1, reducedMotion:software ? 'reduce' : 'no-preference', acceptDownloads:true });
  if(software)context.setDefaultTimeout(90000);
  const page = await context.newPage(), errors = [];
  // The browser still dispatches a real pointer at the button; avoid two costly stationary frames per click on software rasterizers.
  const press = selector => page.locator(selector).click({force:software});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const address=new URL(target.startsWith('http') ? target : pathToFileURL(target).href);
  if(software){address.searchParams.set('quality','performance');address.searchParams.set('textureBudgetMB','8');}
  await page.goto(address.href, { timeout: 180000, waitUntil: 'load' });
  await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 120000 });
  await press('#enterBtn');
  await press('#guideToggle');
  await page.waitForTimeout(1200);
  const state = () => page.evaluate(() => window.__garden.getState());
  const frame = () => page.evaluate(()=>window.__garden.measureFrames(1));
  const steps = [];
  for (const view of ['overview', 'entrance', 'compute', 'field', 'pond', 'aqua', 'control', 'north']) {
    await press(`[data-view="${view}"]`);
    assert.equal((await state()).view, view);await frame();
    if (process.env.CAPTURE_ALL) { await page.waitForTimeout(2200); await page.screenshot({ path: `${out}/${view}.png` }); }
  }
  steps.push('eight views');
  for (const weather of ['clear', 'cloud', 'rain', 'storm', 'heat', 'wind', 'fog']) { await press(`[data-w="${weather}"]`); assert.equal((await state()).weather, weather);await frame(); }
  steps.push('seven weather states');
  await press('[data-w="clear"]');
  for (const quality of ['performance', 'high', 'photo']) { await press(`#quality-${quality}`); assert.equal((await state()).quality, quality);await frame(); }
  await page.waitForFunction(()=>window.__garden.stats().canvas[0]>innerWidth);steps.push('Photo HD increases actual render resolution');
  const normalQuality=software?'performance':'high';
  await press('#quality-'+normalQuality); steps.push('quality modes');
  await press('#dataBtn');
  for(const layer of ['sensors','robotics','compute','network','actuators','irrigation','waterloop']){
    await press(`[data-layer="${layer}"]`);assert.equal((await state()).layers[layer],false);
  }
  await press('#dataBtn');await press('#quality-performance');
  assert.equal((await state()).layers.sensors,false);
  await press('#quality-'+normalQuality);await press('#dataBtn');
  for(const layer of ['sensors','robotics','compute','network','actuators','irrigation','waterloop'])await press(`[data-layer="${layer}"]`);
  for(const scenario of ['drought','oxygen','nutrient','normal']){await press(`[data-s="${scenario}"]`);assert.equal((await state()).scenario,scenario);}
  await press('#dataBtn');steps.push('layers, scenarios, drawer and quality persistence');
  for(const [key,file] of [['architecture','architecture.html'],['story','story.html'],['design','design.html']])assert.ok((await page.locator(`#siteNav [data-page-link="${key}"]`).getAttribute('href')).includes(file));
  steps.push('three independent explanatory page links');
  await press('#tourBtn');assert.equal((await state()).tour,true);await press('#nextTour');await press('#tourBtn');assert.equal((await state()).tour,false);steps.push('guided tour');
  await page.locator('#v7Tod').fill('75');await page.locator('#v7Tod').dispatchEvent('input');assert.equal((await state()).time,.75);
  await page.locator('#daySlider').fill('20');await page.locator('#daySlider').dispatchEvent('input');assert.equal((await state()).day,20);
  await page.locator('#daySlider').fill('46');await page.locator('#daySlider').dispatchEvent('input');
  await page.locator('#v7Tod').fill('44');await page.locator('#v7Tod').dispatchEvent('input');steps.push('time and growth');
  await press('#v7Photo');assert.equal((await state()).photo,true);await press('#v7ExitPhoto');assert.equal((await state()).photo,false);steps.push('photo mode');
  await frame();
  const expected=await page.evaluate(()=>window.__garden.stats().canvas);
  // Save photo starts a blob download. Its completion is the download event,
  // so the click must not also wait for an unrelated page navigation.
  const [download]=await Promise.all([
    page.waitForEvent('download',{timeout:software?180000:30000}),
    page.locator('#v7Shot').click({force:software,noWaitAfter:true})
  ]);
  assert.match(download.suggestedFilename(),/\.png$/);await download.saveAs(`${out}/snapshot.png`);
  const metadata=await sharp(`${out}/snapshot.png`).metadata();assert.deepEqual([metadata.width,metadata.height],expected);
  steps.push('actual PNG snapshot download');
  await press('#v8Walk'); assert.equal((await state()).walkMode, true);
  await press('#v8Third'); await press('#guideClose');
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
  await press('#guideToggle'); await press('[data-view="overview"]'); await press('#guideClose'); await page.waitForTimeout(1600);
  if(!software)await page.screenshot({ path: `${out}/hd-overview.png` });
  const stats = await page.evaluate(() => window.__garden.stats());
  assert.ok(stats.triangles > 0); assert.ok(stats.meshes > 0); assert.deepEqual(errors, []);
  await page.close();
  const failPage=await context.newPage();await failPage.route('**/assets/manifest.json',route=>route.fulfill({status:503,body:'unavailable'}));
  await failPage.goto(address.href,{waitUntil:'domcontentloaded',timeout:180000});await failPage.waitForSelector('#hdRetry');assert.match(await failPage.locator('#hdLoadError').innerText(),/503/);await failPage.unroute('**/assets/manifest.json');await failPage.click('#hdRetry');await failPage.waitForFunction(()=>window.__garden?.ready,null,{timeout:120000});await failPage.close();steps.push('asset failure and retry');
  writeFileSync(`${out}/browser.json`, JSON.stringify({ target, steps, stats, errors }, null, 2));
  console.log(JSON.stringify({ steps, stats, errors }));
  await context.close();
} finally { await browser.close(); }
