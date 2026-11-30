import { chromium, launchOptions } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const target = process.argv[2] || 'http://127.0.0.1:4175/';
const out = process.env.EVIDENCE_DIR || 'evidence'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch(launchOptions);
try {
  const steps = [];
  async function open(query) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage(), requests = [], errors = [];
    page.on('request', r => { if (/\.ktx2(?:\?|$)/.test(r.url())) requests.push(r.url().split('/').pop()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${target}?${query}`, { timeout: 180000, waitUntil: 'load' });
    await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 180000 });
    await page.click('#enterBtn');
    await page.waitForFunction(() => window.__garden.stats().textureDelivery.status === 'budget', null, { timeout: 60000, polling: 250 });
    return { context, page, requests, errors };
  }
  const pond = await open('view=pond&textureBudgetMB=8');
  assert.match(pond.requests[0] || '', /^water-normal\.ktx2$/, `pond upgraded ${pond.requests[0]}`);
  assert.equal((await pond.page.evaluate(() => window.__garden.getState())).view, 'pond');
  const paused = await pond.page.evaluate(() => window.__garden.stats().textureDelivery);
  assert.ok(paused.uploadedBytes > 0 && paused.uploadedBytes < 30 * 1048576);
  await pond.page.click('#guideToggle');
  assert.equal(await pond.page.locator('#hdTextureContinue').isVisible(), true);
  steps.push('pond view upgrades the water normal map first, then pauses at the device budget');
  await pond.page.evaluate(() => document.querySelector('#hdTextureContinue').click());
  await pond.page.waitForFunction(() => window.__garden.stats().textureDelivery.completed >= 2, null, { timeout: 90000, polling: 500 });
  const resumed = await pond.page.evaluate(() => window.__garden.stats().textureDelivery);
  assert.ok(resumed.uploadedBytes > paused.uploadedBytes);
  steps.push('Continue detail raises the ceiling and resumes the queue');
  assert.deepEqual(pond.errors, []);
  await pond.context.close();
  const field = await open('view=field&textureBudgetMB=8');
  assert.match(field.requests[0] || '', /^leaf-/, `field upgraded ${field.requests[0]}`);
  steps.push('field view puts the leaf maps ahead of metal and concrete');
  assert.deepEqual(field.errors, []);
  await field.context.close();
  writeFileSync(`${out}/delivery.json`, JSON.stringify({ target, steps, pondFirst: pond.requests[0], fieldFirst: field.requests[0] }, null, 2));
  console.log(JSON.stringify({ steps, pondFirst: pond.requests[0], fieldFirst: field.requests[0], pausedUploaded: paused.uploadedBytes, resumedUploaded: resumed.uploadedBytes }));
} finally { await browser.close(); }