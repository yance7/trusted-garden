import test from 'node:test';
import assert from 'node:assert/strict';
import { detailBudgetBytes, estimateMipmapBytes, textureFamily, texturePriority } from '../src/delivery-policy.ts';

test('detail maps rank by what the current viewpoint actually shows', () => {
  const field = ['leaf-color.webp', 'soil-color.webp', 'metal-color.webp'];
  assert.ok(texturePriority('field', field[0]) < texturePriority('field', field[2]));
  assert.ok(texturePriority('pond', 'textures/water-normal.ktx2') < texturePriority('pond', 'textures/leaf-color.webp'));
  assert.ok(texturePriority('control', 'textures/metal-orm.webp') < texturePriority('control', 'textures/soil-orm.webp'));
  assert.equal(textureFamily('textures/water-normal.ktx2'), 'water');
  assert.equal(textureFamily('textures/concrete-color.webp'), 'concrete');
});

test('unknown views and families fall back without dropping tasks', () => {
  assert.equal(texturePriority('unknown-view', 'textures/water-normal.ktx2'), texturePriority('overview', 'textures/water-normal.ktx2'));
  assert.ok(texturePriority('overview', 'textures/unlisted-map.webp') >= 9);
});

test('uploaded budget estimates exceed the compressed payload and respect device memory', () => {
  assert.equal(estimateMipmapBytes({ width: 4096, height: 4096, bytes: 1000 }), 1750);
  assert.equal(detailBudgetBytes(8, 0), 512 * 1024 * 1024);
  assert.equal(detailBudgetBytes(2, 0), 256 * 1024 * 1024);
  assert.equal(detailBudgetBytes(undefined, 0), 512 * 1024 * 1024);
  assert.equal(detailBudgetBytes(8, 128), 128 * 1024 * 1024);
});