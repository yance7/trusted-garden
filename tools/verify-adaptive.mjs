import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const target = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.env.EVIDENCE_DIR || 'evidence'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launchOptions);
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  // Pace real draws on a fast workstation so each mode sees the same slow delivery.
  await context.addInitScript(() => {
    const nativeFrame = window.requestAnimationFrame.bind(window);
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    const pending = new Map();
    window.requestAnimationFrame = callback => {
      const timer = setTimeout(() => pending.set(timer, nativeFrame(time => { pending.delete(timer); callback(time); })), 33);
      return timer;
    };
    window.cancelAnimationFrame = timer => {clearTimeout(timer);if(pending.has(timer))nativeCancel(pending.get(timer));pending.delete(timer);};
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(target, { timeout: 180000, waitUntil: 'load' });
  await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 180000 });
  await page.click('#enterBtn'); await page.click('#guideToggle');
  const stats = () => page.evaluate(() => window.__garden.stats());
  const steps = [];
  assert.equal((await page.evaluate(() => window.__garden.getState())).quality, 'auto');
  const initial = await stats();
  assert.equal(initial.renderScale, 1);
  assert.equal(initial.canvas[0], 1440);
  steps.push('auto is the default and starts at native resolution');
  await page.waitForFunction(() => window.__garden.stats().renderScale < 1, null, { timeout: 90000, polling: 500 });
  const dropped = await stats();
  assert.ok(dropped.canvas[0] < initial.canvas[0], `render buffer must shrink (${dropped.canvas[0]})`);
  steps.push(`auto lowered render scale to ${dropped.renderScale.toFixed(2)} under a sustained slow budget`);
  await page.waitForFunction(() => /Auto · \d+%/.test(document.querySelector('#quality-auto')?.textContent || ''), null, { timeout: 5000 });
  steps.push('auto label reports the live render percentage');
  await page.screenshot({ path: `${out}/auto-dropped.png` });
  await page.click('#quality-high');
  await page.waitForTimeout(9000);
  const manual = await stats();
  assert.equal(manual.renderScale, 1);
  assert.equal(manual.canvas[0], initial.canvas[0]);
  steps.push('manual High keeps native resolution for the same slow frames');
  await page.click('#quality-auto');
  await page.waitForFunction(() => window.__garden.stats().renderScale < 1, null, { timeout: 90000, polling: 500 });
  steps.push('returning to Auto adapts again from a fresh baseline');
  assert.deepEqual(errors, []);
  writeFileSync(`${out}/adaptive.json`, JSON.stringify({ target, steps, initial, dropped, manual, errors }, null, 2));
  console.log(JSON.stringify({ steps, initialScale: initial.renderScale, droppedScale: dropped.renderScale, errors }));
  await context.close();
} finally { await browser.close(); }