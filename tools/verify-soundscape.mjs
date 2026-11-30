import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, launchOptions } from './browser.mjs';

const target = new URL(process.argv[2] || 'http://127.0.0.1:4175/');
target.searchParams.set('lang', 'en');
const out = process.env.EVIDENCE_DIR || 'evidence/exploration-audio';
mkdirSync(out, { recursive: true });

// Tap the final browser mix in parallel with the speakers. The tap's own output stays silent.
function observeMix() {
  let mix, tap, contextCount = 0;
  const connect = AudioNode.prototype.connect, NativeContext = window.AudioContext;
  window.AudioContext = class extends NativeContext {
    constructor(...args) { super(...args); contextCount++; }
  };
  AudioNode.prototype.connect = function (destination, ...args) {
    if (this instanceof DynamicsCompressorNode && destination === this.context.destination) mix = this;
    return connect.call(this, destination, ...args);
  };
  function recorderWorklet() {
    class StereoRecorder extends AudioWorkletProcessor {
      constructor() {
        super();
        this.port.onmessage = ({ data: count }) => {
          this.left = new Float32Array(count); this.right = new Float32Array(count); this.cursor = 0;
        };
      }
      process(inputs) {
        if (!this.left || !inputs[0].length) return true;
        const [left, right] = inputs[0], length = Math.min(left.length, this.left.length - this.cursor);
        this.left.set(left.subarray(0, length), this.cursor);
        this.right.set((right || left).subarray(0, length), this.cursor);
        this.cursor += length;
        if (this.cursor === this.left.length) {
          this.port.postMessage({ left: this.left, right: this.right, channels: inputs[0].length }, [this.left.buffer, this.right.buffer]);
          this.left = this.right = null;
        }
        return true;
      }
    }
    registerProcessor('farm-evidence-stereo', StereoRecorder);
  }
  window.__farmAudioProbe = {
    count: () => contextCount,
    state: () => mix?.context.state ?? 'unopened',
    async record(seconds) {
      const context = mix.context;
      if (!tap) {
        const url = URL.createObjectURL(new Blob(['(' + recorderWorklet.toString() + ')();'], { type: 'text/javascript' }));
        try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
        tap = new AudioWorkletNode(context, 'farm-evidence-stereo', { channelCount: 2, outputChannelCount: [2] });
        connect.call(mix, tap); connect.call(tap, context.destination);
      }
      const response = new Promise(resolve => { tap.port.onmessage = event => resolve(event.data); });
      tap.port.postMessage(Math.round(seconds * context.sampleRate));
      const { left, right, channels } = await response;
      const bytes = new Uint8Array(left.length * 4), view = new DataView(bytes.buffer);
      let energy = 0, difference = 0, peak = 0, high = 0;
      for (let i = 0; i < left.length; i++) {
        energy += left[i] ** 2 + right[i] ** 2; difference += (left[i] - right[i]) ** 2;
        if (i) high += (left[i] - left[i - 1]) ** 2 + (right[i] - right[i - 1]) ** 2;
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
        view.setInt16(i * 4, Math.round(Math.min(1, Math.max(-1, left[i])) * 32767), true);
        view.setInt16(i * 4 + 2, Math.round(Math.min(1, Math.max(-1, right[i])) * 32767), true);
      }
      let binary = '';
      for (let start = 0; start < bytes.length; start += 16384) binary += String.fromCharCode(...bytes.subarray(start, start + 16384));
      return { pcm: btoa(binary), sampleRate: context.sampleRate, channels, seconds, rms: Math.sqrt(energy / (left.length * 2)),
        stereoDifference: Math.sqrt(difference / left.length), brightness: high / Math.max(.000001, energy), peak };
    }
  };
}

function writeExcerpt(clips) {
  const sampleRate = clips[0].sampleRate;
  const gain = Math.min(14, .85 / Math.max(...clips.map(clip => clip.peak)));
  const chunks = [], gap = Buffer.alloc(Math.round(sampleRate * .17) * 4), chapters = [];
  let frames = 0;
  for (const clip of clips) {
    assert.equal(clip.channels, 2); assert.equal(clip.sampleRate, sampleRate);
    const bytes = Buffer.from(clip.pcm, 'base64'), length = bytes.length / 4;
    chapters.push({ label: clip.label, start: frames / sampleRate, seconds: clip.seconds });
    for (let frame = 0; frame < length; frame++) {
      const fade = Math.min(1, frame / (sampleRate * .045), (length - frame - 1) / (sampleRate * .045));
      for (const offset of [frame * 4, frame * 4 + 2]) bytes.writeInt16LE(Math.round(bytes.readInt16LE(offset) * gain * fade), offset);
    }
    chunks.push(bytes, gap); frames += length + gap.length / 4;
  }
  chunks.pop();
  const pcm = Buffer.concat(chunks), header = Buffer.alloc(44);
  header.write('RIFF'); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  writeFileSync(join(out, 'field-soundscape.wav'), Buffer.concat([header, pcm]));
  return { file: 'field-soundscape.wav', sampleRate, channels: 2, bits: 16, gain, chapters };
}

const browser = await chromium.launch(launchOptions);
try {
  const context = await browser.newContext({ viewport: { width: 960, height: 640 } });
  await context.addInitScript(observeMix);
  const page = await context.newPage(), errors = [], clips = [], captions = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const load = async () => {
    await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForFunction(() => window.__garden?.ready, null, { timeout: 180000 });
  };
  const stats = () => page.evaluate(() => window.__garden.stats());
  const waitSound = room => page.waitForFunction(room => window.__garden.stats().sound.active && window.__garden.stats().sound.room === room, room);
  const station = async id => {
    await page.locator('#guideToggle').click();
    await page.locator('[data-device="' + id + '"]').click();
    await page.locator('#stationConsole[open]').waitFor();
  };
  const close = () => page.locator('#stationConsole [data-close]').click();
  const record = async (label, seconds, moving = false) => {
    const pending = page.evaluate(sec => window.__farmAudioProbe.record(sec), seconds);
    if (moving) {
      await page.keyboard.down('w'); await page.keyboard.down('a');
      try { await page.waitForFunction(() => window.__farmCaptions.some(text => /boards/i.test(text)), null, { timeout: 8000 }); }
      finally { await page.keyboard.up('w'); await page.keyboard.up('a'); }
    }
    const clip = { label, ...await pending };
    assert.ok(clip.rms > .0004 && clip.peak > .002, label + ' must contain audible signal');
    assert.ok(clip.stereoDifference > .00006, label + ' must contain spatial stereo signal');
    clips.push(clip); return clip;
  };
  await load();
  assert.equal(await page.evaluate(() => window.__farmAudioProbe.count()), 0);
  assert.equal((await stats()).sound.context, 'unopened');
  assert.equal((await stats()).sound.active, false);
  await page.locator('#enterBtn').click();
  await waitSound('outside');
  assert.equal((await stats()).sound.spatialEmitters, 4);
  assert.equal((await stats()).sound.nearest, 'pond');
  await page.evaluate(() => {
    window.__farmCaptions = [];
    new MutationObserver(() => { const value = document.getElementById('soundCaption').textContent; if (value) window.__farmCaptions.push(value); })
      .observe(document.getElementById('soundCaption'), { childList: true, subtree: true });
  });
  await page.locator('#guideToggle').click();
  await page.locator('#soundCaptions').check();
  const volume = page.locator('#soundVolume');
  await volume.press('End');
  await volume.press('PageDown'); await volume.press('PageDown');
  await volume.press('ArrowLeft'); await volume.press('ArrowLeft');
  await page.locator('#guideClose').click();
  await page.waitForFunction(() => window.__farmCaptions.some(text => /pond|fish/i.test(text)));
  await record('Boots on the pond boardwalk', 2.8, true);
  await page.waitForFunction(() => window.__farmCaptions.some(text => /boards/i.test(text)));
  captions.push(...await page.evaluate(() => window.__farmCaptions));

  await station('pond');
  await page.waitForFunction(() => window.__garden.stats().activity === 'touch');
  await page.locator('[data-record="pond-quiet"]').click();
  await page.locator('[data-clip="1"]').click();
  await page.locator('[data-record="pond-burst"]').click();
  await page.locator('[data-record="aerate"]').click();
  await close();
  await waitSound('control');
  assert.equal((await stats()).sound.nearest, 'fans');
  await record('Control pavilion server fans', 2.4);

  await station('aquaponics');
  await waitSound('greenhouse');
  assert.equal((await stats()).sound.nearest, 'stream');
  const before = await record('Greenhouse before return-pump adjustment', 1.75);
  for (const [index, id] of ['tank', 'filter', 'beds', 'return'].entries()) {
    await page.locator('[data-node="' + index + '"]').click();
    await page.locator('[data-record="loop-' + id + '"]').click();
  }
  await page.locator('[data-record="circulate"]').click();
  await close();
  await page.waitForFunction(() => window.__garden.stats().operations.circulating);
  const after = await record('Greenhouse with the return pump running', 2.65);
  assert.ok(after.rms > before.rms * 1.35, 'the operator decision must change the recorded water signal at the same location');

  await page.locator('#quickSound').click();
  await page.waitForFunction(() => window.__farmAudioProbe.state() === 'suspended');
  assert.equal((await stats()).sound.active, false);
  await load();
  const saved = (await stats()).sound;
  assert.equal(saved.muted, true); assert.equal(saved.volume, .78); assert.equal(saved.captions, true);
  assert.equal(await page.evaluate(() => window.__farmAudioProbe.count()), 0);
  await page.locator('#enterBtn').click();
  assert.equal((await stats()).sound.active, false);
  await page.locator('#quickSound').click();
  await waitSound('outside');
  assert.ok((await stats()).operations.aerating);
  await record('Aerated pond from the deck', 3.5);
  await page.keyboard.press('v');
  await page.locator('#guideToggle').click();
  await page.locator('#sampleHere').click();
  await page.waitForFunction(() => window.__garden.stats().headVisible && window.__garden.stats().activity === 'crouch-sample');
  await page.waitForFunction(() => {
    const progress=window.__garden.stats().actionProgress;
    return progress === undefined || (progress >= .44 && progress <= .66);
  });
  await page.screenshot({ path: join(out, 'researcher-sampling.png') });

  const other = await context.newPage();
  await other.bringToFront();
  let visibility = 'background tab';
  if (!(await page.evaluate(() => document.hidden))) {
    // Headless Chrome can mark every tab visible. Dispatch the standard event with its hidden flag set.
    visibility = 'Page Visibility API event (headless tabs remain visible)';
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }
  await page.waitForFunction(() => window.__farmAudioProbe.state() === 'suspended', null, { polling: 80 });
  await page.bringToFront();
  if (visibility !== 'background tab') await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => window.__farmAudioProbe.state() === 'running', null, { polling: 80 });
  await other.close();
  assert.deepEqual(errors, []);
  const wav = writeExcerpt(clips), measurements = clips.map(({ pcm, ...summary }) => summary);
  const report = { target: target.href, initialContexts: 0, spatialEmitters: 4, savedPreferences: saved, visibility, captions, measurements, wav, errors };
  writeFileSync(join(out, 'soundscape.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ directory: out, visibility, measurements, wav, errors }));
  await context.close();
} finally { await browser.close(); }
