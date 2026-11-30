import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveScale, percentile95 } from '../src/adaptive.ts';
import { rippleFor, rippleOffset } from '../src/ripple.ts';

function window(a, start, frameMs = 30) {
  let changed = false;
  for (const now of [start, start + 1000, start + 2000]) changed = a.record(frameMs, now) || changed;
  return changed;
}

test('p95 ignores the fastest half of frames and tolerates empty windows', () => {
  assert.equal(percentile95([]), 0);
  assert.equal(percentile95([1, 2, 3, 4, 5]), 5);
  assert.equal(percentile95([16, 16, 16, 40]), 40);
});

test('auto quality lowers resolution only after sustained over-budget windows', () => {
  const a = new AdaptiveScale({warmupMs: 0});
  assert.equal(window(a, 0), false, 'first slow window is not enough');
  assert.equal(a.scale, 1);
  assert.equal(window(a, 3000), true, 'second slow window steps down');
  assert.ok(Math.abs(a.scale - .85) < 1e-9);
  for (let start = 6000; start <= 21000; start += 3000) window(a, start);
  assert.ok(Math.abs(a.scale - .6) < 1e-9, 'scale clamps at the floor');
  assert.equal(window(a, 30000), false, 'no further changes at the floor');
});

test('auto quality recovers slowly and never exceeds native resolution', () => {
  const a = new AdaptiveScale({warmupMs: 0}); a.reset(.6);
  window(a, 0, 10); window(a, 3000, 10);
  assert.equal(a.scale, .6, 'two calm windows are not enough');
  window(a, 6000, 10);
  assert.ok(a.scale > .6 && a.scale < 1, 'third calm window lifts the scale');
  for (let start = 9000; start <= 60000; start += 3000) window(a, start, 10);
  assert.equal(a.scale, 1);
});

test('mid-range frame times hold the current scale and outliers are ignored', () => {
  const a = new AdaptiveScale({warmupMs: 0});
  for (let start = 0; start <= 18000; start += 3000) window(a, start, 16);
  assert.equal(a.scale, 1);
  assert.equal(a.record(400, 20000), false, 'tab-switch outliers are ignored');
});

test('repeated severe stalls lower Auto while isolated background intervals do not', () => {
  const auto = new AdaptiveScale();
  auto.record(800, 800);
  auto.record(16, 816);
  assert.equal(auto.record(700, 1516), false);
  assert.equal(auto.record(850, 2366), false);
  assert.equal(auto.record(620, 2986), true);
  assert.equal(auto.scale, .6);
});

test('pond and aquaponics ripple with independent phase and drift', () => {
  const pond = rippleFor('pond'), aqua = rippleFor('aqua');
  assert.notDeepEqual(pond.phase, aqua.phase);
  assert.notDeepEqual(pond.speed, aqua.speed);
  const p = rippleOffset(pond, 12), q = rippleOffset(aqua, 12);
  assert.ok(Math.abs(p[0] - q[0]) > .01 && Math.abs(p[1] - q[1]) > .01);
  assert.ok(pond.speed[0] * aqua.speed[0] < 0, 'surfaces drift in opposing directions');
});