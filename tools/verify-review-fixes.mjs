import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const target=process.argv[2]||'http://127.0.0.1:4175/',out=process.env.EVIDENCE_DIR||'evidence';
const browser=await chromium.launch(launchOptions),results=[];
async function step(name,fn){await fn();results.push(name);}
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});await page.goto(target+'?view=overview');await page.waitForFunction(()=>window.__garden?.ready,null,{timeout:120000});await page.click('#enterBtn');
  await step('number keys synchronize current viewpoint and story',async()=>{
    await page.keyboard.press('4');await page.click('#guideToggle');
    assert.equal(await page.locator('[data-view="field"]').getAttribute('aria-current'),'true');assert.match(await page.locator('#storyKicker').innerText(),/experimental field|玉米试验/i);
  });
  await step('weather and picture settings are separately operable',async()=>{
    const weather=page.locator('#v7Tod'),quality=page.locator('#quality-high');
    await weather.scrollIntoViewIfNeeded();await weather.fill('70');await quality.click();
    assert.equal((await page.evaluate(()=>window.__garden.getState())).time,.7);
    assert.equal((await page.evaluate(()=>window.__garden.getState())).quality,'high');
  });
  await step('systems and projected flow modes work',async()=>{
    await page.click('[data-mode="flow"]');await page.waitForSelector('#dataflow line',{state:'attached'});
    assert.equal(await page.locator('#drawer').isVisible(),true);await page.click('#dataBtn');
    await page.click('[data-mode="spatial"]');await page.click('[data-mode="systems"]');
    assert.equal((await page.evaluate(()=>window.__garden.getState())).view,'compute');
  });
  await step('Escape exits the guide, tour and photo',async()=>{
    await page.click('#tourBtn');await page.keyboard.press('Escape');assert.equal((await page.evaluate(()=>window.__garden.getState())).tour,false);
    await page.click('#guideToggle');await page.click('#v7Photo');await page.keyboard.press('Escape');assert.equal((await page.evaluate(()=>window.__garden.getState())).photo,false);
    await page.click('#guideClose');
  });
  await step('exposed hotspots respond to real pointer clicks',async()=>{
    await page.evaluate(()=>window.__garden.focus('overview'));await page.waitForTimeout(1500);
    const visible=page.locator('#labels .hotspot:visible');assert.ok(await visible.count()>0);
    let clicked=false;for(const button of await visible.all()){try{await button.click({timeout:700});clicked=true;break;}catch{}}
    assert.ok(clicked);
  });
  await step('growth and visibility invalidate cached shadows',async()=>{
    await page.click('#guideToggle');const before=await page.evaluate(()=>window.__garden.stats().shadowRevision);
    await page.locator('#daySlider').fill('30');await page.waitForFunction(n=>window.__garden.stats().shadowRevision>n,before);
    const revision=await page.evaluate(()=>window.__garden.stats().shadowRevision);
    await page.click('[data-layer="sensors"]');await page.waitForFunction(n=>window.__garden.stats().shadowRevision>n,revision);
  });
  await page.close();
  await step('missing preview does not block entry',async()=>{
    const p=await browser.newPage();await p.route('**/assets/previews/soil-normal.webp',r=>r.fulfill({status:503,body:'unavailable'}));
    await p.goto(target);await p.waitForFunction(()=>window.__garden?.ready,null,{timeout:90000});await p.click('#enterBtn');
    assert.ok((await p.evaluate(()=>window.__garden.stats())).triangles>0);await p.close();
  });
  await step('narrow screens retain viewpoint and display controls',async()=>{
    const p=await browser.newPage({viewport:{width:390,height:844}});await p.goto(target);await p.waitForFunction(()=>window.__garden?.ready,null,{timeout:120000});await p.click('#enterBtn');await p.click('#guideToggle');
    await p.locator('#hdMobileView').selectOption('pond');assert.equal((await p.evaluate(()=>window.__garden.getState())).view,'pond');
    await p.locator('#hdMobileMode').selectOption('flow');await p.waitForSelector('#dataflow line',{state:'attached'});await p.close();
  });
  mkdirSync(out,{recursive:true});writeFileSync(out+'/review-regressions.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));
}finally{await browser.close();}
