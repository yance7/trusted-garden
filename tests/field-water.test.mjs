import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lampAt, pond, riceBed, rippleFor, surfaceMoisture, swimFish } from '../src/ripple.ts';

test('wood wets in rain and retains moisture while the sun dries it', () => {
  const wet = surfaceMoisture(.30, 'rain', 18);
  const justCleared = surfaceMoisture(wet, 'clear', .016);
  assert.ok(wet > .98 && justCleared > .97);
  assert.ok(surfaceMoisture(wet, 'clear', 120) < justCleared);
  assert.ok(surfaceMoisture(wet, 'heat', 60) < surfaceMoisture(wet, 'clear', 60));
  const stepped = surfaceMoisture(surfaceMoisture(wet, 'clear', 20), 'clear', 40);
  assert.ok(Math.abs(stepped - surfaceMoisture(wet, 'clear', 60)) < 1e-12);
});

test('the pond school stays submerged and within the real coping, and the leaders surface', () => {
  const p = { x: 0, y: 0, z: 0, heading: 0, wake: 0 }, wakes = new Set();
  for (let fish=0;fish<17;fish++) for(let t=0;t<100;t+=.21) {
    swimFish(fish,t,p);
    assert.ok(Math.hypot(p.x-pond.x,p.z-pond.z) + .34 < pond.radius);
    assert.ok(p.y + .065 < pond.level && p.y > .31);
    assert.ok(Number.isFinite(p.heading));
    if (p.wake > .75) wakes.add(fish);
  }
  assert.equal(wakes.size,17);
});

test('the rice bed touches the existing north-deck route and has its own water drift', () => {
  const survey = JSON.parse(readFileSync(new URL('../public/assets/inventory.json', import.meta.url)));
  const deck = survey.sourceObjects.find(o=>o.name==='North_Deck').bounds;
  assert.ok(riceBed.x+riceBed.halfWidth < deck.lo[0] && deck.lo[0]-(riceBed.x+riceBed.halfWidth) < .25);
  assert.ok(riceBed.z > deck.lo[2] && riceBed.z < deck.hi[2]);
  assert.notDeepEqual(rippleFor('rice').speed,rippleFor('pond').speed);
  assert.notDeepEqual(rippleFor('rice').phase,rippleFor('aqua').phase);
});

test('dusk and dawn bring up the path lighting progressively', () => {
  assert.equal(lampAt(.5),0);
  assert.equal(lampAt(1),1);
  assert.ok(lampAt(.93)>lampAt(.89) && lampAt(.89)>lampAt(.84));
  assert.ok(Math.abs(lampAt(.09)-lampAt(.91))<1e-10);
});
