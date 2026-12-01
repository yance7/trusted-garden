import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const target = new URL(process.argv[2] || 'http://127.0.0.1:4175/');
const out = process.env.EVIDENCE_DIR || 'evidence';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launchOptions);
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage(), errors = [], steps = [];
  if(process.env.SOFTWARE_RENDERING)page.setDefaultTimeout(120000);
  const input = await context.newCDPSession(page);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(target.href, { timeout: 180000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 180000 });
  await page.locator('#enterBtn').tap();
  await page.waitForFunction(() => window.__garden.getState().walkMode && !window.__garden.stats().headVisible);
  const state = () => page.evaluate(() => window.__garden.getState());
  const entrance = (await state()).position;
  assert.ok(Math.hypot(entrance[0] - 13.2, entrance[2] - 9.1) < .08 && Math.abs(entrance[1] - .43) < .04);
  assert.equal(await page.locator('#hdJoystick').isVisible(), true);
  assert.equal(await page.locator('#fieldGuide').isVisible(), false);
  assert.equal(await page.locator('#storyStrip').isVisible(), false);
  assert.equal(await page.locator('#daySlider').isVisible(), false);
  steps.push('The default entrance opens first-person exploration on the pond deck; the guide stays folded.');

  const perspective=page.locator('#quickPerson');
  await perspective.tap();await page.waitForFunction(()=>window.__garden.getState().person==='third'&&window.__garden.stats().headVisible);
  assert.ok(Math.hypot(...(await state()).position.map((v,i)=>v-entrance[i]))<.03);
  await perspective.tap();await page.waitForFunction(()=>window.__garden.getState().person==='first'&&!window.__garden.stats().headVisible);
  const stick = await page.locator('#hdJoystick').boundingBox();
  assert.ok(stick && stick.width >= 80 && stick.x >= 0 && stick.y + stick.height <= 845);
  const cx = stick.x + stick.width / 2, cy = stick.y + stick.height / 2;
  const touchPoint = (x, y) => ({ x, y, id: 1, radiusX: 4, radiusY: 4, force: .8 });
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(cx, cy)] });
  await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchPoint(cx, cy - stick.height * .33)] });
  await page.waitForFunction(([x, , z]) => {
    const p = window.__garden.getState().position;
    return Math.hypot(p[0] - x, p[2] - z) > .38;
  }, entrance);
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => window.__garden.stats().activity === 'idle');
  await page.evaluate(() => window.__garden.measureFrames(12));
  const idle = (await state()).position;
  await page.evaluate(() => window.__garden.measureFrames(12));
  const settled = (await state()).position;
  assert.ok(Math.hypot(settled[0] - idle[0], settled[2] - idle[2]) < .025);
  steps.push('A real touch drag moves the capsule and releasing the stick settles both the body and the gait.');
  steps.push('The touch HUD switches first and third person in place.');
  if(!process.env.SOFTWARE_RENDERING)await page.screenshot({ path: join(out, 'mobile-walk.png') });

  await page.locator('#guideToggle').tap();
  assert.equal(await page.locator('#guideToggle').getAttribute('aria-expanded'), 'true');
  assert.equal(await page.locator('#hdJoystick').isVisible(), false);
  for (const anchor of ['map', 'research', 'weather', 'tools']) assert.ok(await page.locator('.guide-index a[href="#guide-' + anchor + '"]').isVisible());
  const guide = await page.locator('#fieldGuide').boundingBox();
  assert.ok(guide && guide.x >= -1 && guide.x + guide.width <= 391 && guide.y >= -1 && guide.y + guide.height <= 845);
  if(!process.env.SOFTWARE_RENDERING)await page.screenshot({ path: join(out, 'mobile-guide.png') });
  await page.keyboard.down('w');
  await page.evaluate(() => window.__garden.measureFrames(12));
  await page.keyboard.up('w');
  const guided = (await state()).position;
  assert.ok(Math.hypot(guided[0] - settled[0], guided[2] - settled[2]) < .025);
  steps.push('The open guide fits the viewport, hides the stick, and captures movement keys.');

  await page.locator('#v8Third').tap();
  await page.evaluate(()=>{
    window.__observedSamplingPose=false;
    function observe(){
      const {activity,headVisible,actionProgress}=window.__garden.stats();
      if(activity==='crouch-sample' && headVisible && actionProgress>=.44 && actionProgress<=.67){window.__observedSamplingPose=true;return;}
      requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  });
  await page.locator('#sampleHere').tap();
  await page.waitForFunction(()=>window.__observedSamplingPose);
  assert.equal(await page.locator('#fieldGuide').isVisible(), false);
  if(!process.env.SOFTWARE_RENDERING)await page.screenshot({ path: join(out, 'mobile-sample.png') });
  await page.locator('#guideToggle').tap();
  await page.locator('#v8Exit').tap();
  await page.locator('#guideClose').tap();
  assert.equal((await state()).walkMode, false);
  assert.equal(await page.locator('#hdJoystick').isVisible(), false);
  steps.push('The guide switches to third person, plays the sampling gesture, and returns to orbit.');

  await perspective.tap();await page.waitForFunction(()=>window.__garden.getState().person==='third');
  const camera=()=>page.evaluate(()=>window.__garden.stats().camera);
  const lookFinger={x:260,y:335,id:2,radiusX:4,radiusY:4,force:.8};
  const jointStart=(await state()).position;
  await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchPoint(cx,cy)]});
  await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchPoint(cx,cy),lookFinger]});
  await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touchPoint(cx,cy-stick.height*.25),{...lookFinger,x:194}]});
  await page.waitForFunction(([x,,z])=>{const p=window.__garden.stats().position;return Math.hypot(p[0]-x,p[2]-z)>.22;},jointStart);
  await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[touchPoint(cx,cy-stick.height*.25)]});
  await page.waitForFunction(()=>window.__garden.stats().activity==='idle');
  const released=await camera();
  await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...lookFinger,x:108}]});
  await page.waitForFunction(([x,,z])=>{const p=window.__garden.stats().camera;return Math.hypot(p[0]-x,p[2]-z)>.20;},released);
  await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  steps.push('Two touches steer and turn independently; releasing the walking stick leaves the look finger active.');

  await page.evaluate(()=>window.__garden.useStation('control'));
  await page.locator('#stationConsole [data-close]').tap();
  await page.locator('#stationNearby select').waitFor();
  for (const [width,height] of [[320,568],[390,844],[667,375],[844,390]]) {
    await page.setViewportSize({width,height});
    const obstructed=await page.evaluate(()=>{
      const bounds=selector=>document.querySelector(selector).getBoundingClientRect();
      const separate=(a,b)=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top;
      const pairs=[['#hdJoystick','#stationNearby'],['#stationNearby','.hud-actions'],['#whereAmI','.hud-actions'],['#hudClock','.hud-actions']];
      return pairs.filter(([a,b])=>!separate(bounds(a),bounds(b)));
    });
    assert.deepEqual(obstructed,[],`HUD controls must have separate touch targets at ${width} × ${height}`);
  }
  await perspective.tap();
  await page.locator('#stationNearby [data-near-open]').tap();
  assert.equal(await page.locator('#stationConsole').isVisible(),true);
  steps.push('Nearby instruments, the joystick, the location and the camera controls stay clear in portrait and landscape.');
  assert.deepEqual(errors, []);
  writeFileSync(join(out, 'mobile.json'), JSON.stringify({ target: target.href, entrance, settled, guide, steps, errors }, null, 2));
  console.log(JSON.stringify({ entrance, settled, steps, errors }));
  await context.close();
} finally { await browser.close(); }
