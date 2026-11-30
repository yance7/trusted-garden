import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createTechnician } from '../tools/assets/character.mjs';

test('the authored rig supplies a moving action for every field activity and separately articulated boots', () => {
  const { clips, bones } = createTechnician();
  assert.ok(Array.isArray(clips), 'the export must contain authored motion');
  for (const name of ['idle', 'start', 'walk', 'run', 'turn', 'crouch-sample', 'touch']) {
    const clip = clips.find(candidate => candidate.name === name);
    assert.ok(clip?.tracks.length && clip.duration > .2, name);
    assert.ok(clip.tracks.some(track => new Set(track.values).size > 2), name);
  }
  assert.equal(bones.ankleL.parent, bones.kneeL);
  assert.equal(bones.ankleR.parent, bones.kneeR);
});

test('alternating walking contacts land on the sampled ground and cease when stationary', async () => {
  const { Character } = await import('../src/character.ts');
  const { root, clips } = createTechnician();
  const character = new Character(root, clips);
  const position = new Vector3(0, .19, 0), events = [];
  const motion = {
    facingYaw: 0, velocityX: 0, velocityZ: -1.65, turnRate: 0, grounded: true, action: null, actionProgress: 0,
    surfaceAt: () => ({ height: .19, surface: 'wood', normal: { x: 0, y: 1, z: 0 } })
  };
  character.onFootstep = event => events.push(event);
  for (let i = 0; i < 150; i++) {
    position.z -= 1.65 / 60;
    const previous = events.length;
    character.update(position, 0, 1.65, 1 / 60, false, i / 60, motion);
    if (events.length > previous) {
      const event = events.at(-1), ankle = character.bones[event.side === 'left' ? 'ankleL' : 'ankleR'];
      const sole = ankle.localToWorld(new Vector3(0, -.087, 0));
      assert.ok(sole.distanceTo(event.position) < .008, 'the actual rigged boot must touch at its sound source');
    }
  }
  assert.ok(events.length >= 4 && events.length <= 9);
  for (const [i, event] of events.entries()) {
    assert.equal(event.surface, 'wood');
    assert.ok(Math.abs(event.position.y - .19) < .014);
    if (i) assert.notEqual(event.side, events[i - 1].side);
  }
  const count = events.length;
  motion.velocityZ = 0;
  for (let i = 0; i < 60; i++) character.update(position, 0, 0, 1 / 60, false, 3 + i / 60, motion);
  assert.equal(events.length, count);
});

test('at the contact frame the gloved fingertip meets a reachable display while both boots stay down', async () => {
  const { Character } = await import('../src/character.ts');
  const { root, clips } = createTechnician(), character = new Character(root, clips);
  const position = new Vector3(0, .2, 0), target = new Vector3(-.12, 1.62, -.43);
  const motion = { facingYaw: 0, velocityX: 0, velocityZ: 0, turnRate: 0, grounded: true,
    action: 'touch', actionProgress: .54, touchTarget: target,
    surfaceAt: () => ({ height: .2, surface: 'concrete', normal: { x: 0, y: 1, z: 0 } }) };
  character.update(position, 0, 0, 1 / 60, false, 1, motion);
  const finger = character.bones.wristL.localToWorld(new Vector3(0, -.098, .012));
  assert.ok(finger.distanceTo(target) < .024, `index finger is ${finger.distanceTo(target).toFixed(3)} m from the panel`);
  for (const ankle of [character.bones.ankleL, character.bones.ankleR]) assert.ok(Math.abs(ankle.localToWorld(new Vector3(0, -.087, 0)).y - .2) < .012);
});
