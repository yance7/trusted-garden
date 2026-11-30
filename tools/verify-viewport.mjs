import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const target=process.argv[2] || 'http://127.0.0.1:4175/';
const out=process.env.EVIDENCE_DIR || 'evidence/viewport';mkdirSync(out,{recursive:true});
const browser=await chromium.launch(launchOptions);
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[],results=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(target);await page.waitForFunction(()=>window.__garden?.ready,null,{timeout:180000});await page.click('#enterBtn');
  for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:360,height:720},{width:320,height:720}]){
    await page.setViewportSize(viewport);
    assert.equal(await page.locator('#fieldGuide').isVisible(),false);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+'/field-'+viewport.width+'.png'});
    await page.click('#guideToggle');
    const slider=page.locator('#daySlider');await slider.scrollIntoViewIfNeeded();
    const hit=await slider.evaluate(s=>{const r=s.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id;});
    assert.equal(hit,'daySlider');
    await page.click('#dataBtn');await page.locator('#drawer').scrollIntoViewIfNeeded();
    const bounds=await page.locator('#drawer').boundingBox();assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=viewport.width+1);
    await page.click('#dataBtn');await page.screenshot({path:out+'/guide-'+viewport.width+'.png'});await page.click('#guideClose');results.push(viewport);
  }
  assert.deepEqual(errors,[]);writeFileSync(out+'/results.json',JSON.stringify({results,errors},null,2));console.log(JSON.stringify(results));
} finally { await browser.close(); }
