import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import sharp from 'sharp';
import { chromium, launchOptions } from './browser.mjs';

const base = process.argv[2] || 'http://127.0.0.1:4175/';
const out = resolve(process.env.EVIDENCE_DIR || 'evidence/exploration');
const publish = process.argv.includes('--guide-images');
const quick = process.argv.includes('--quick');
mkdirSync(out, { recursive:true });
if (publish) mkdirSync('public/field-guide', {recursive:true});
const browser = await chromium.launch(launchOptions);
try {
  const page = await browser.newPage({viewport:{width:quick?1366:1920,height:quick?768:1080},acceptDownloads:true, locale:'en-US'});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,500));}});
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:120000});
  await page.waitForFunction(()=>window.__garden?.ready || document.querySelector('#hdRetry'),null,{timeout:180000});
  if(!await page.evaluate(()=>window.__garden?.ready))throw Error(await page.locator('#loading').innerText());
  await page.waitForTimeout(650);
  await page.screenshot({path:join(out,'arrival.png')});
  const initial=await page.evaluate(()=>performance.getEntriesByType('resource').reduce((sum,item)=>sum+item.encodedBodySize,0));
  await page.click('#enterBtn');
  if(!quick){
    await page.click('#guideToggle');
    await page.click('#quality-photo');
    await page.click('#guideClose');
    await page.waitForFunction(()=>['complete','compatible','budget','retry'].includes(window.__garden.stats().textureDelivery.status),null,{timeout:240000});
  }
  const rows=[];
  async function capture(name){
    const downloaded=page.waitForEvent('download');
    await page.evaluate(()=>document.getElementById('v7Shot').click());
    const path=join(out,name+'.png');await (await downloaded).saveAs(path);
    const meta=await sharp(path).metadata();
    if(!quick&&(meta.width<3840||meta.height<2160))throw Error(name+' exported below 4K: '+meta.width+'x'+meta.height);
    if(publish && ['corn','rice','pond','control','aqua','field'].includes(name))
      await sharp(path).resize({width:1280,withoutEnlargement:true}).webp({quality:86}).toFile(join('public/field-guide',name+'.webp'));
    rows.push({name,width:meta.width,height:meta.height});console.log('Captured',name,meta.width,meta.height);
  }
  const address=page.url();
  for(const name of ['field','corn','rice','aqua','pond','control']){
    await page.evaluate(()=>document.querySelector('[data-w="clear"]').click());
    await page.evaluate(id=>window.__garden.photograph(id),name);await page.waitForTimeout(quick?250:650);await capture(name);
  }
  await page.goto(address.split('?')[0]);
  await page.waitForFunction(()=>window.__garden?.ready,null,{timeout:180000});await page.click('#enterBtn');
  if(!quick){await page.click('#guideToggle');await page.click('#quality-photo');await page.click('#guideClose');
    await page.waitForFunction(()=>['complete','compatible','budget'].includes(window.__garden.stats().textureDelivery.status),null,{timeout:240000});}
  await page.evaluate(()=>window.__garden.setTime(.19));
  if((await page.evaluate(()=>window.__garden.getState())).person==='first')await page.keyboard.press('v');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>window.__garden.stats().activity==='walk');
  await capture('footstep');await page.keyboard.up('w');
  await page.evaluate(()=>window.__garden.sample());
  await page.waitForFunction(()=>window.__garden.stats().activity==='crouch-sample' && window.__garden.stats().actionProgress>=.44);
  await capture('sampling');
  await page.evaluate(()=>window.__garden.useStation('control'));
  await page.locator('#stationConsole [data-close]').click();
  if((await page.evaluate(()=>window.__garden.getState())).person==='first')await page.keyboard.press('v');
  await page.waitForFunction(()=>window.__garden.stats().activity==='touch' && window.__garden.stats().actionProgress>=.43);
  await capture('touch');
  const stats=await page.evaluate(()=>window.__garden.stats());
  writeFileSync(join(out,'captures.json'),JSON.stringify({base,initialBytes:initial,stats,rows,errors},null,2));
  if(errors.length)throw Error('Browser errors: '+errors.join('\n'));
} finally {await browser.close();}
