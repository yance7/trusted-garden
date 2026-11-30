import { chromium, launchOptions } from './browser.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.env.EVIDENCE_DIR || 'evidence/exploration';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launchOptions);
const routes = ['entrance','field','pond','aqua','control','north','compute','overview'];

function metrics(samples) {
  const sorted = [...samples].sort((a,b) => a-b);
  return { frames: samples.length, p50: sorted[Math.ceil(samples.length*.50)-1],
    p95: sorted[Math.ceil(samples.length*.95)-1], mean: samples.reduce((a,b)=>a+b,0)/samples.length };
}

async function measure(page, mobile = false) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__garden?.ready, null, {timeout:180000});
  const entry = await page.evaluate(() => [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
    .map(r => ({file:new URL(r.name).pathname, bytes:r.encodedBodySize})));
  await page.click('#enterBtn');
  await page.waitForFunction(() => ['complete','budget','compatible','retry'].includes(window.__garden.stats().textureDelivery.status),null,{timeout:240000});
  await page.waitForTimeout(6500);
  const runs=[], all=[];
  for (let pass=0; pass<(mobile?1:3); pass++) {
    const frames=[];
    for (const view of routes) {
      await page.evaluate(v => window.__garden.focus(v),view);
      await page.waitForTimeout(450);
      frames.push(...await page.evaluate(n => window.__garden.measureFrames(n),mobile?90:150));
    }
    await page.keyboard.press('g');
    await page.keyboard.down('w');
    frames.push(...await page.evaluate(() => window.__garden.measureFrames(180)));
    await page.keyboard.up('w');
    await page.keyboard.press('g');
    const summary=metrics(frames);
    runs.push(summary);all.push(...frames);
    console.log(mobile?'Mobile touch viewport on desktop GPU':'1080p Auto',JSON.stringify(summary));
  }
  const state=await page.evaluate(() => window.__garden.stats());
  return { initialBytes:entry.reduce((n,r)=>n+r.bytes,0), entry, runs, ...metrics(all),
    renderer:state.renderer, canvas:state.canvas, autoScale:state.renderScale, errors };
}

try {
  const desktop=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1,locale:'en-US'});
  const result=await measure(await desktop.newPage());
  await desktop.close();
  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'en-US'});
  const mobileEmulation=await measure(await mobile.newPage(),true);
  await mobile.close();
  const report={recordedAt:new Date().toISOString(),...result,mobileEmulation};
  writeFileSync(out+'/performance.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify({initialBytes:result.initialBytes,desktopP95:result.p95,mobileEmulationP95:mobileEmulation.p95,gpu:result.renderer}));
  if(result.errors.length || mobileEmulation.errors.length || result.initialBytes>20*1024*1024 || result.p95>25 || mobileEmulation.p95>1000/30)process.exitCode=1;
} finally {await browser.close();}
