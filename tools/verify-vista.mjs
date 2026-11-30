import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { chromium, launchOptions } from './browser.mjs';
import { fieldPhotos } from '../src/field-photos.ts';

const base = process.argv[2] ?? 'http://127.0.0.1:4173/';
const out = process.env.EVIDENCE_DIR ?? 'evidence/vista';
const fallback = process.argv.includes('--without-ridge');
const photo = process.argv.includes('--4k');
const allGuidePhotos = process.argv.includes('--guide');
const browser = await chromium.launch(launchOptions);
mkdirSync(out, { recursive: true });
try {
  const page = await browser.newPage({ viewport: photo ? { width: 1920, height: 1080 } : { width: 1440, height: 900 }, reducedMotion: 'reduce', acceptDownloads:true });
  const errors = [], records = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (/THREE.*(?:Shader Error|VALIDATE_STATUS)/i.test(message.text())) errors.push(message.text()); });
  if (fallback) await page.route('**/field-guide/valley-*.webp', route => route.abort());
  const url = new URL(base);
  url.searchParams.set('quality', photo ? 'photo' : 'high');
  url.searchParams.set('lang', 'en');
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 150000 });
  const horizonRequests = () => page.evaluate(() => performance.getEntriesByType('resource')
    .filter(r => r.name.includes('/field-guide/valley-')).map(r => ({name:new URL(r.name).pathname,bytes:r.encodedBodySize})));
  const beforeEntry = await horizonRequests();
  assert.ok(!beforeEntry.some(r => r.name.endsWith('valley-ridgeline.webp')), 'The large skyline belongs after entry');
  await page.click('#enterBtn');
  await page.waitForFunction(() => ['complete','compatible','budget','retry'].includes(window.__garden.stats().textureDelivery.status), null, { timeout: 240000 });
  await page.evaluate(() => window.__garden.measureFrames(12));
  const views = [
    ['boardwalk', null, 'clear', .11], ['plots', 'field', 'clear', .21],
    ['pond', 'pond', 'clear', .18], ['rain', 'field', 'rain', .28],
    ['mist', 'field', 'fog', .22], ['evening', 'field', 'clear', .93],
  ];
  if(allGuidePhotos)for(const [id,frame] of Object.entries(fieldPhotos))views.push(['guide-'+id,id,id==='pond'?'rain':'clear',frame.time]);
  for (const [name, view, weather, time] of views) {
    await page.evaluate(({view, weather, time}) => {
      if (view) window.__garden.photograph(view);
      document.querySelector(`[data-w="${weather}"]`).click();
      window.__garden.setTime(time);
    }, {view, weather, time});
    await page.evaluate(() => window.__garden.measureFrames(10));
    const download = page.waitForEvent('download');
    await page.evaluate(() => document.getElementById('v7Shot').click());
    const path = join(out, name + '.png');
    await (await download).saveAs(path);
    const { width, height } = await sharp(path).metadata();
    const current = await page.evaluate(() => window.__garden.stats());
    assert.deepEqual([width, height], current.canvas);
    if (photo) assert.deepEqual([width, height], [3840, 2160]);
    records.push({ name, weather, time, width, height, eye: current.camera });
  }
  const resources = await horizonRequests();
  if (fallback) {
    // A missing outside asset must leave the procedural terrain, sky and scene fully drawable.
    const { channels } = await sharp(readFileSync(join(out, 'boardwalk.png'))).stats();
    assert.ok(channels[1].stdev > 12);
  } else {
    assert.ok(resources.some(r=>r.name.endsWith('valley-preview.webp') && r.bytes>0), 'Playable skyline preview loaded');
    const maxTexture = await page.evaluate(()=>{const gl=document.getElementById('gl').getContext('webgl2');return gl.getParameter(gl.MAX_TEXTURE_SIZE);});
    if(maxTexture>=8192)assert.ok(resources.some(r=>r.name.endsWith('valley-ridgeline.webp') && r.bytes>0),'Detailed skyline loaded after entry');
  }
  assert.deepEqual(errors, []);
  writeFileSync(join(out, 'views.json'), JSON.stringify({base, records, beforeEntry, resources, errors}, null, 2));
  console.log(JSON.stringify({ views: records.length, size: [records[0].width,records[0].height], resources, errors }));
} finally { await browser.close(); }
