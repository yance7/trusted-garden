import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';

test('sound is gesture-gated, while caption-only mode identifies the local environment and foot surface', async () => {
  const { Soundscape } = await import('../src/soundscape.ts');
  const captions = [], scene = new Soundscape(text => captions.push(text));
  try {
    const camera = new PerspectiveCamera();
    camera.position.set(9.6, 2, 8.7);
    scene.setCaptions(true);
    scene.setMuted(true);
    scene.update(camera, 'clear', 'normal');
    assert.equal(scene.active, false);
    assert.equal(captions.length, 0, 'preview is silent and captions begin on entry');
    await scene.unlock();
    scene.update(camera, 'clear', 'normal');
    scene.footstep({ side: 'left', strength: .5, surface: 'wood', position: { x: 9.6, y: .43, z: 8.7 } });
    assert.ok(captions.some(text => /pond|aerat|bubbl|鱼|增氧|气泡/i.test(text)));
    assert.ok(captions.some(text => /wood|board|木/i.test(text)));
    assert.equal(scene.active, false);
  } finally { scene.dispose(); }
});
