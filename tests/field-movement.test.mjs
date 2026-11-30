import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const wall = { name: 'Wall', min: [.9, 0, -8], max: [1.2, 2.8, 8] };
const boardwalk = { name: 'Pond_Boardwalk_Link', min: [-3, -.04, -4], max: [3, .19, 4] };
const soil = { name: 'Plot_B_Soil', min: [-3, -.04, 4], max: [3, .44, 8] };

async function makePhysics(boxes = [wall], surfaces = [boardwalk, soil]) {
  const { FieldPhysics } = await import('../src/physics.ts');
  return FieldPhysics.create(boxes, surfaces);
}

test('a running capsule slides along a thin wall at the same position across render rates', async () => {
  const results = [];
  for (const fps of [30, 60, 120]) {
    const physics = await makePhysics();
    try {
      physics.place(0, 0);
      for (let i = 0; i < fps; i++) physics.move(1 / fps, 4, 2);
      const { x, y, z } = physics.position;
      assert.ok(x > .55 && x < .7, `body stayed outside the wall: ${x}`);
      assert.ok(z > 1.5 && z < 2.06, `body slid along the wall: ${z}`);
      assert.ok(Math.abs(y - .19) < .025);
      results.push([x, y, z]);
    } finally { physics.dispose(); }
  }
  for (const result of results.slice(1)) {
    for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(result[axis] - results[0][axis]) < .025);
  }
});

test('the feet step onto a raised bed and report the struck surface', async () => {
  const physics = await makePhysics();
  try {
    physics.place(0, 3.2);
    assert.equal(physics.surfaceAt(0, 3.2).surface, 'wood');
    for (let i = 0; i < 100; i++) physics.move(1 / 60, 0, 1.6);
    assert.ok(physics.position.z > 5.3);
    assert.ok(Math.abs(physics.position.y - .44) < .025);
    assert.equal(physics.surfaceAt(0, physics.position.z).surface, 'soil');
    assert.ok(physics.grounded);
  } finally { physics.dispose(); }
});

test('the arrival deck connects to a walkable exit and the capsule cannot enter the pond', async () => {
  const inventory = JSON.parse(readFileSync('public/assets/inventory.json'));
  const deck = inventory.sourceObjects.find(item => item.name === 'Pond_View_Deck');
  const physics = await makePhysics(inventory.collisions, [{ name: deck.name, min: deck.bounds.lo, max: deck.bounds.hi }]);
  try {
    physics.place(13.2, 9.1);
    assert.ok(Math.abs(physics.position.x - 13.2) < .001 && Math.abs(physics.position.z - 9.1) < .001);
    assert.equal(physics.surfaceAt(13.2, 9.1).surface, 'wood');
    for (let i = 0; i < 120; i++) physics.move(1 / 60, 2, 0);
    assert.ok(physics.position.x > 15.5);
    physics.place(9.5, .3);
    for (let i = 0; i < 120; i++) physics.move(1 / 60, 0, 4);
    assert.ok(physics.position.z < 1.65);
  } finally { physics.dispose(); }
});

test('one continuous capsule walk links the entrance, maize path, pond and the doors of both working buildings', async t => {
  const { walkSurvey } = await import('../src/walk-survey.ts');
  const inventory = JSON.parse(readFileSync('public/assets/inventory.json'));
  const { ground, obstacles } = walkSurvey(inventory);
  const physics = await makePhysics(obstacles, ground);
  const stops = [], seen = new Set();
  let metres = 0;
  function walkTo(label, x, z, expectedSurface) {
    const distance = Math.hypot(x - physics.position.x, z - physics.position.z);
    const ticks = Math.ceil((distance / 1.7 + 2.5) * 60);
    for (let tick = 0; tick < ticks; tick++) {
      const px = physics.position.x, pz = physics.position.z, dx = x - px, dz = z - pz;
      const remaining = Math.hypot(dx, dz);
      if (remaining < .075) break;
      const rate = Math.min(1.7, remaining * 5.5) / remaining;
      physics.move(1 / 60, dx * rate, dz * rate);
      const travelled = Math.hypot(physics.position.x - px, physics.position.z - pz);
      assert.ok(travelled < .09, 'each update is a physical step');
      metres += travelled;
    }
    const p = physics.position, remaining = Math.hypot(x - p.x, z - p.z);
    assert.ok(remaining < .08, label + ' stopped at ' + [p.x, p.y, p.z].map(value => value.toFixed(2)).join(', '));
    if (expectedSurface) {
      const surface = physics.surfaceAt(p.x, p.z).surface;
      assert.equal(surface, expectedSurface, label); seen.add(surface);
      stops.push({ label, x: +p.x.toFixed(2), z: +p.z.toFixed(2), surface });
    }
  }
  try {
    assert.ok(physics.place(13.2, 9.1));
    walkTo('West end of the arrival deck', 5.4, 9.1);
    walkTo('Visitor spine', .1, 9.1);
    walkTo('South end of the spine', .1, -6.7);
    walkTo('West of the pavilion wall', -1.18, -8.2);
    walkTo('Entrance court', -1.18, -14.30, 'concrete');
    walkTo('Visitor gate', 0, -14.35, 'concrete');
    walkTo('West of the entrance sign', -1.16, -14.25);
    walkTo('West side of the pavilion', -1.16, -8.1);
    walkTo('Main spine', .1, -6.65);
    walkTo('Plot B crosswalk', .1, .42);
    walkTo('Maize path between the middle rows', -6.0, .42, 'soil');
    walkTo('Leave the maize plot', .1, .42);
    walkTo('Pond link', .3, 4.56);
    walkTo('Pond boardwalk', 5.47, 4.56, 'wood');
    walkTo('Back to the spine', .1, 4.56);
    walkTo('South spine', .1, -6.65);
    walkTo('West exterior', -1.18, -8.2);
    walkTo('South exterior', -1.18, -14.68);
    walkTo('East of the entrance arch', 7.65, -14.68);
    walkTo('Outside the pavilion door', 7.62, -12.04);
    walkTo('Inside the control room', 3.55, -12.04, 'concrete');
    walkTo('Exit through the same door', 7.62, -12.04);
    walkTo('Greenhouse approach', 9.67, -12.05);
    walkTo('Inside the greenhouse doorway', 9.67, -9.70, 'concrete');
    assert.equal(seen.size, 3);
    t.diagnostic(JSON.stringify({ metres: +metres.toFixed(1), stops }));
  } finally { physics.dispose(); }
});
