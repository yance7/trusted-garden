import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPixelRatio } from '../src/render-budget.ts';

test('performance caps the drawing buffer near 1600x900', () => {
  const dpr = renderPixelRatio({ width: 1920, height: 1080, quality: 'performance', devicePixelRatio: 2, hardwareLimit: 16384, scale: 1 });
  assert.ok(Math.abs(dpr - Math.sqrt(1600 * 900 / (1920 * 1080))) < 1e-9);
  assert.ok(Math.round(1920 * dpr) <= 1600);
});

test('high honours device pixel ratio within a 4K budget', () => {
  assert.equal(renderPixelRatio({ width: 1920, height: 1080, quality: 'high', devicePixelRatio: 1, hardwareLimit: 16384, scale: 1 }), 1);
  assert.equal(renderPixelRatio({ width: 1920, height: 1080, quality: 'high', devicePixelRatio: 2, hardwareLimit: 16384, scale: 1 }), 2);
  assert.equal(renderPixelRatio({ width: 3840, height: 2160, quality: 'high', devicePixelRatio: 2, hardwareLimit: 16384, scale: 1 }), 1);
});

test('photo HD guarantees at least 2x and respects hardware limits', () => {
  assert.equal(renderPixelRatio({ width: 1440, height: 900, quality: 'photo', devicePixelRatio: 1, hardwareLimit: 16384, scale: 1 }), 2);
  const limited = renderPixelRatio({ width: 8000, height: 4000, quality: 'photo', devicePixelRatio: 2, hardwareLimit: 4096, scale: 1 });
  assert.equal(limited, 4096 / 8000);
  assert.equal(renderPixelRatio({ width: 1440, height: 900, quality: 'high', devicePixelRatio: 1, hardwareLimit: 100, scale: 1 }), .5);
});

test('the Auto scale only applies to the auto tier and never exceeds the tier cap', () => {
  assert.equal(renderPixelRatio({ width: 1440, height: 900, quality: 'auto', devicePixelRatio: 1, hardwareLimit: 16384, scale: .85 }), .85);
  assert.equal(renderPixelRatio({ width: 1440, height: 900, quality: 'auto', devicePixelRatio: 1, hardwareLimit: 16384, scale: .6 }), .6);
  assert.equal(renderPixelRatio({ width: 1440, height: 900, quality: 'high', devicePixelRatio: 1, hardwareLimit: 16384, scale: .6 }), 1);
});