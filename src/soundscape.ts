import { Quaternion, Vector3, type Camera } from 'three';
import { localized } from './locale.ts';
import type { FootContact, Point3, Surface } from './physics.ts';
import { feeder } from './feeding.ts';

export interface SoundPreferences { volume: number; muted: boolean; captions: boolean }
export interface FieldOperation { aerating: boolean; irrigating: boolean; circulating: boolean }
type Room = 'outside' | 'greenhouse' | 'control';
type Emitter = 'pump' | 'pond' | 'stream' | 'fans';
type Bed = Emitter | 'wind' | 'rain';
const settingsKey = 'trusted-garden.audio';
const normalOperation: FieldOperation = { aerating: true, irrigating: false, circulating: true };
const sites: Record<Emitter, { at: Point3; room: Room; gain: number }> = {
  pump: { at: { x: -2.53, y: .56, z: -2.77 }, room: 'outside', gain: .46 },
  pond: { at: { x: 9.72, y: 1.25, z: 5.55 }, room: 'outside', gain: .61 },
  stream: { at: { x: 7.06, y: .86, z: -5.72 }, room: 'greenhouse', gain: .54 },
  fans: { at: { x: 1.85, y: 1.52, z: -10.36 }, room: 'control', gain: .43 }
};
const emitters = Object.keys(sites) as Emitter[];
const doors = { greenhouse: [10, -10.4], control: [6.05, -12] } as const;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const sampleRate = 22050;

function randomSequence(seed: number) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

function readPreferences(): SoundPreferences {
  const defaults = { volume: .52, muted: false, captions: false };
  try {
    const raw = typeof window !== 'undefined' && window.localStorage.getItem(settingsKey);
    if (!raw) return defaults;
    const stored = JSON.parse(raw);
    return { volume: Number.isFinite(stored.volume) ? clamp(stored.volume, 0, 1) : defaults.volume,
      muted: stored.muted === true, captions: stored.captions === true };
  } catch { return defaults; }
}

function roomAt(p: Point3): Room {
  if (p.y <= 3.8 && p.x >= 4.74 && p.x <= 15.26 && p.z >= -10.42 && p.z <= -3.38) return 'greenhouse';
  if (p.y <= 3.36 && p.x >= -.1 && p.x <= 6.08 && p.z >= -12.77 && p.z <= -8.95) return 'control';
  return 'outside';
}

function wallAmount(listener: Point3, listenerRoom: Room, sourceRoom: Room) {
  if (listenerRoom === sourceRoom) return 0;
  if (listenerRoom !== 'outside' && sourceRoom !== 'outside') return .98;
  const door = doors[(listenerRoom !== 'outside' ? listenerRoom : sourceRoom) as 'greenhouse' | 'control'];
  const distance = Math.hypot(listener.x - door[0], listener.z - door[1]);
  return .16 + .80 * clamp(distance / 4.2, 0, 1);
}

/** Render short local PCM recordings with overlapping loop ends and independent noise seeds. */
function makeBed(context: AudioContext, kind: Bed, seed: number) {
  const random = randomSequence(seed), seconds = kind === 'pond' || kind === 'stream' ? 4.9 : 3.47;
  const count = Math.round(seconds * sampleRate), overlap = Math.round(.20 * sampleRate);
  const samples = new Float32Array(count + overlap);
  let low = 0, middle = 0, high = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate, white = random() * 2 - 1;
    low += (white - low) * .012; middle += (white - middle) * .15; high += (white - high) * .54;
    switch (kind) {
      case 'pump': {
        const rotor = 2 * Math.PI * 48.7 * t + .06 * Math.sin(t * 3.7);
        samples[i] = (.24 * Math.sin(rotor) + .11 * Math.sin(2 * rotor + .35) + .075 * Math.sin(3 * rotor) +
          .045 * Math.sin(6 * rotor) + .23 * (middle - low)) * (.91 + .09 * Math.cos(t * 5.6));
        break;
      }
      case 'fans': {
        const blades = 2 * Math.PI * 179.6 * t + .18 * Math.sin(t * 1.31);
        samples[i] = .075 * Math.sin(blades) + .038 * Math.sin(blades * 2) + .053 * Math.sin(2 * Math.PI * 184.2 * t) +
          (.42 * middle + .10 * (high - middle)) * (.84 + .16 * Math.cos(t * 18.3));
        break;
      }
      case 'pond': samples[i] = .37 * low + .13 * middle; break;
      case 'stream': samples[i] = (.60 * middle + .16 * (high - middle)) * (.76 + .10 * Math.cos(t * 2.1) + .12 * Math.sin(t * 4.8)); break;
      case 'wind': samples[i] = (1.10 * low + .17 * (middle - low)) * (.58 + .27 * Math.sin(t * 1.25) + .12 * Math.cos(t * 2.55)); break;
      case 'rain': samples[i] = (.45 * middle + .34 * (high - middle) + .16 * (white - high)) * (.8 + .12 * Math.sin(t * 2.2)); break;
    }
  }
  if (kind === 'pond' || kind === 'stream' || kind === 'rain') {
    const bubbles = kind === 'pond', rain = kind === 'rain';
    for (let t = .025; t < seconds + .18; t += (bubbles ? .047 : rain ? .018 : .037) + random() * (bubbles ? .23 : .11)) {
      const start = Math.floor(t * sampleRate), hz = bubbles ? 305 + random() * 730 : 740 + random() * 1540;
      const decay = .012 + random() * (bubbles ? .051 : .027), amp = (bubbles ? .22 : .095) * (.4 + .6 * random());
      const end = Math.min(samples.length - start, Math.ceil(5 * decay * sampleRate));
      for (let j = 0; j < end; j++) {
        const s = j / sampleRate, bend = bubbles ? 1.5 : -1.55;
        samples[start + j] += amp * (1 - Math.exp(-s * 850)) * Math.exp(-s / decay) *
          Math.sin(2 * Math.PI * hz * s * (1 + bend * s));
      }
    }
  }
  const buffer = context.createBuffer(1, count, sampleRate), pcm = buffer.getChannelData(0);
  pcm.set(samples.subarray(0, count));
  for (let i = 0; i < overlap; i++) {
    const blend = .5 - .5 * Math.cos(Math.PI * i / overlap);
    pcm[i] = samples[count + i] * (1 - blend) + samples[i] * blend;
  }
  return buffer;
}

function makeFootfall(context: AudioContext, surface: Surface, seed: number) {
  const random = randomSequence(seed), wood = surface === 'wood', dirt = surface === 'soil';
  const buffer = context.createBuffer(1, Math.ceil(.35 * sampleRate), sampleRate), pcm = buffer.getChannelData(0);
  const heelHz = (wood ? 108 : dirt ? 64 : 88) * (.90 + random() * .20);
  const toeDelay = .045 + random() * .035;
  let low = 0, grain = 0;
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate, white = random() * 2 - 1;
    low += .09 * (white - low); grain += (dirt ? .18 : .38) * (white - grain);
    const attack = Math.min(1, t * 550), toe = Math.max(0, t - toeDelay);
    const heelEnvelope = attack * Math.exp(-t / (wood ? .069 : .046));
    const toeEnvelope = toe > 0 ? Math.min(1, toe * 380) * Math.exp(-toe / (dirt ? .069 : .033)) : 0;
    const thud = Math.sin(2 * Math.PI * heelHz * t * (.86 + .28 * Math.exp(-t * 37)));
    const grit = dirt ? .68 * grain + .65 * low : .42 * grain + .19 * white;
    pcm[i] = heelEnvelope * (.53 * thud + grit) + toeEnvelope * (.55 * grit + .17 * Math.sin(2 * Math.PI * (heelHz * 1.7) * toe));
    if (wood) pcm[i] += heelEnvelope * (.20 * Math.sin(2 * Math.PI * 238 * t) + .09 * Math.sin(2 * Math.PI * 463 * t));
    if (!wood && !dirt) pcm[i] += attack * Math.exp(-t * 100) * .31 * (white - grain);
  }
  return buffer;
}

function makeSplash(context: AudioContext) {
  const buffer = context.createBuffer(1, sampleRate * .65, sampleRate), pcm = buffer.getChannelData(0), random = randomSequence(4729);
  let damped = 0;
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate, noise = random() * 2 - 1;
    damped += .23 * (noise - damped);
    const ripple = Math.max(0, t - .105), tail = Math.max(0, t - .24);
    pcm[i] = (damped + .10 * noise) * (Math.min(1, t * 240) * Math.exp(-t * 35) +
      .62 * Math.min(1, ripple * 155) * Math.exp(-ripple * 19) + .28 * Math.min(1, tail * 80) * Math.exp(-tail * 14));
  }
  return buffer;
}

interface Channel { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; panner?: PannerNode; level: number; hz: number }
function positioned(context: AudioContext, at: Point3, near: number) {
  const panner = context.createPanner();
  panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse'; panner.refDistance = near; panner.maxDistance = 70; panner.rolloffFactor = 1.32;
  if (panner.positionX) { panner.positionX.value = at.x; panner.positionY.value = at.y; panner.positionZ.value = at.z; }
  else panner.setPosition(at.x, at.y, at.z);
  return panner;
}

export class Soundscape {
  private prefs = readPreferences(); private entered = false; private disposed = false;
  private context?: AudioContext; private master?: GainNode; private limiter?: DynamicsCompressorNode;
  private channels = new Map<Bed, Channel>(); private steps = new Map<Surface, AudioBuffer[]>();
  private fish?: AudioBuffer; private auger?:AudioBuffer; private nextFish = 0; private take = 0;
  private pos = new Vector3(); private direction = new Vector3(); private up = new Vector3(); private rotation = new Quaternion();
  private room: Room = 'outside'; private dominant: Emitter | 'wind' = 'wind';
  private captionRegion = ''; private lastCaption = new Map<string, number>(); private onCaption?: (text: string) => void;
  private events = new AbortController();
  private voices = new Set<AudioBufferSourceNode>();

  constructor(onCaption?: (text: string) => void) {
    this.onCaption = onCaption;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { void this.syncPlayback(); }, { signal: this.events.signal });
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => { void this.context?.suspend().catch(() => {}); }, { signal: this.events.signal });
      window.addEventListener('pageshow', () => { void this.syncPlayback(); }, { signal: this.events.signal });
      window.addEventListener('garden:language', () => { this.captionRegion = ''; this.lastCaption.clear(); }, { signal: this.events.signal });
    }
  }

  get preferences(): Readonly<SoundPreferences> { return this.prefs; }
  get active() { return this.entered && !this.prefs.muted && this.prefs.volume > 0 && this.context?.state === 'running'; }
  get status() { return { entered: this.entered, context: this.context?.state ?? 'unopened', room: this.room, nearest: this.dominant,
    active: this.active, spatialEmitters: [...this.channels.values()].filter(channel => channel.panner).length }; }

  private save() {
    try { if (typeof window !== 'undefined') window.localStorage.setItem(settingsKey, JSON.stringify(this.prefs)); } catch { /* Ephemeral browsing still supports audio. */ }
  }
  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.prefs.volume = clamp(value, 0, 1); this.save(); void this.syncPlayback();
  }
  setMuted(value: boolean) { this.prefs.muted = value; this.save(); void this.syncPlayback(); }
  setCaptions(value: boolean) {
    this.prefs.captions = value; this.captionRegion = ''; this.lastCaption.clear(); this.save();
    if (!value) this.onCaption?.('');
  }

  async unlock() { this.entered = true; await this.syncPlayback(); }

  private async syncPlayback() {
    if (!this.entered || this.disposed) return;
    if (this.prefs.muted || this.prefs.volume === 0 || (typeof document !== 'undefined' && document.hidden)) {
      if (this.context && this.context.state !== 'closed') await this.context.suspend().catch(() => {});
      return;
    }
    const Audio = typeof window !== 'undefined' && (window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!Audio) return;
    try {
      if (!this.context) {
        this.context = new Audio({ latencyHint: 'interactive' });
        // Resume during the browser's click activation window, before synthesising the local buffers.
        const resumed = this.context.resume();
        this.build(this.context);
        await resumed;
      } else if (this.context.state !== 'running') await this.context.resume();
      if (this.master && this.context.state !== 'closed') this.master.gain.setTargetAtTime(this.prefs.volume * .9, this.context.currentTime, .065);
    } catch { /* A blocked audio device still permits exploring and reading captions. */ }
  }

  private build(context: AudioContext) {
    this.limiter = context.createDynamicsCompressor();
    this.limiter.threshold.value = -17; this.limiter.knee.value = 14; this.limiter.ratio.value = 3;
    this.limiter.attack.value = .005; this.limiter.release.value = .18;
    this.master = context.createGain(); this.master.gain.value = 0;
    this.master.connect(this.limiter).connect(context.destination);
    for (const [index, id] of ([...emitters, 'wind', 'rain'] as Bed[]).entries()) {
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
      source.buffer = makeBed(context, id, 9901 + index * 1301); source.loop = true;
      filter.type = 'lowpass'; filter.frequency.value = 6400; filter.Q.value = .54; gain.gain.value = 0;
      source.connect(filter).connect(gain);
      const site = sites[id as Emitter], panner = site ? positioned(context, site.at, id === 'pond' ? 2.65 : 1.85) : undefined;
      if (panner) gain.connect(panner).connect(this.master); else gain.connect(this.master);
      source.start(0, index * .31);
      this.channels.set(id, { source, filter, gain, panner, level: -1, hz: -1 });
    }
    for (const [index, surface] of (['wood', 'soil', 'concrete'] as Surface[]).entries()) {
      this.steps.set(surface, Array.from({ length: 4 }, (_, take) => makeFootfall(context, surface, 12431 + index * 211 + take * 99)));
    }
    this.fish = makeSplash(context); this.nextFish = context.currentTime + 4.7;
  }

  private caption(key: string, en: string, zh: string, interval = 4) {
    if (!this.entered || !this.prefs.captions || (typeof document !== 'undefined' && document.hidden)) return;
    const now = performance.now() / 1000;
    if (now - (this.lastCaption.get(key) ?? -Infinity) < interval) return;
    this.lastCaption.set(key, now); this.onCaption?.(localized(en, zh));
  }

  feedCycle() {
    this.caption('feed','Feeder motor and pellets striking the water','投喂机转动，颗粒落入水面',1);
    if(!this.active||!this.context)return;
    if(!this.auger){
      const buffer=this.context.createBuffer(1,Math.round(sampleRate*4.8),sampleRate), pcm=buffer.getChannelData(0), random=randomSequence(13082);
      let grain=0;
      for(let i=0;i<pcm.length;i++){
        const t=i/sampleRate, spindle=Math.sin(t*2*Math.PI*76)+.32*Math.sin(t*2*Math.PI*152);
        const ramp=clamp(t/.22,0,1)*clamp((4.27-t)/.42,0,1);
        const since=(t-1.11)%.81, crack=t>=1.11&&t<4.75?Math.exp(-since*18)*(.54+.46*Math.cos(since*76)**2):0;
        grain=.75*grain+.25*(random()*2-1);
        pcm[i]=ramp*spindle*(.092+.019*Math.sin(t*14)) + grain*crack*.76;
      }
      this.auger=buffer;
    }
    this.play(this.auger,{x:feeder.x,y:1.65,z:feeder.z},.83,1,2.2);
  }

  private play(buffer: AudioBuffer, at: Point3, volume: number, rate: number, near: number) {
    if (!this.active || !this.context || !this.master) return;
    const source = this.context.createBufferSource(), gain = this.context.createGain(), pan = positioned(this.context, at, near);
    source.buffer = buffer; source.playbackRate.value = rate; gain.gain.value = volume;
    source.connect(gain).connect(pan).connect(this.master);
    this.voices.add(source);
    source.onended = () => { this.voices.delete(source); source.disconnect(); gain.disconnect(); pan.disconnect(); };
    source.start();
  }

  footstep(contact: FootContact) {
    if (!this.entered) return;
    const labels = { wood: ['Boots on wet boards', '靴子踏过潮湿的木板'], soil: ['Boots press into soil', '靴子踩在泥土上'],
      concrete: ['Boots on concrete', '靴子踏过混凝土路面'] } as const;
    const [en, zh] = labels[contact.surface];
    this.caption('foot-' + contact.surface, en, zh, 5);
    const bank = this.steps.get(contact.surface);
    if (!bank) return;
    const take = this.take++;
    this.play(bank[take % bank.length], contact.position, .55 + clamp(contact.strength, 0, 1) * .47,
      (contact.side === 'left' ? .97 : 1.025) + .023 * Math.sin(take * 2.3), 1.20);
  }

  update(camera: Camera, weather: string, scenario: string, operation: FieldOperation = normalOperation) {
    if (!this.entered || this.disposed || (typeof document !== 'undefined' && document.hidden)) return;
    camera.getWorldPosition(this.pos); this.room = roomAt(this.pos);
    const distances = emitters.map(id => ({ id, distance: this.pos.distanceTo(sites[id].at) * (1 + 1.7 * wallAmount(this.pos, this.room, sites[id].room)) }));
    const closest = distances.reduce((a, b) => a.distance <= b.distance ? a : b);
    this.dominant = closest.distance < 8.5 ? closest.id : 'wind';
    if (this.prefs.captions) {
      const key = this.dominant + (this.dominant === 'pond' ? operation.aerating : this.dominant === 'pump' ? operation.irrigating : this.dominant === 'stream' ? operation.circulating : weather);
      if (key !== this.captionRegion) {
        this.captionRegion = key;
        const messages = {
          pump: operation.irrigating ? ['Irrigation pump running', '灌溉泵正在运转'] : ['Quiet irrigation manifold', '灌溉阀组周围很安静'],
          pond: operation.aerating ? ['Pond aerator bubbling', '鱼塘增氧器冒出气泡'] : ['Fish move near the pond surface', '鱼在塘面附近游动'],
          stream: operation.circulating ? ['Water runs through the greenhouse beds', '水流过温室栽培床'] : ['Water drips from the greenhouse beds', '水滴从温室栽培床落下'],
          fans: ['Server fans humming', '服务器风扇嗡鸣'], wind: ['Wind through field leaves', '风吹过田间叶片']
        };
        this.caption('ambient-' + key, messages[this.dominant][0], messages[this.dominant][1], 3);
      }
    }
    if (!this.active || !this.context) return;
    const context = this.context, now = context.currentTime, listener = context.listener;
    camera.getWorldDirection(this.direction); camera.getWorldQuaternion(this.rotation);
    this.up.set(0, 1, 0).applyQuaternion(this.rotation);
    if (listener.positionX) {
      listener.positionX.value = this.pos.x; listener.positionY.value = this.pos.y; listener.positionZ.value = this.pos.z;
      listener.forwardX.value = this.direction.x; listener.forwardY.value = this.direction.y; listener.forwardZ.value = this.direction.z;
      listener.upX.value = this.up.x; listener.upY.value = this.up.y; listener.upZ.value = this.up.z;
    } else { listener.setPosition(this.pos.x, this.pos.y, this.pos.z); listener.setOrientation(this.direction.x, this.direction.y, this.direction.z, this.up.x, this.up.y, this.up.z); }
    const raining = weather === 'rain' || weather === 'storm';
    const levels: Record<Bed, number> = { pump: operation.irrigating ? 1 : .035, pond: operation.aerating ? (scenario === 'oxygen' ? 1.2 : 1) : .14,
      stream: operation.circulating ? 1 : .13, fans: 1, wind: weather === 'storm' || weather === 'wind' ? .84 : .35, rain: raining ? (weather === 'storm' ? .58 : .32) : 0 };
    for (const [id, channel] of this.channels) {
      const site = sites[id as Emitter], wall = wallAmount(this.pos, this.room, site?.room ?? 'outside');
      const level = (site?.gain ?? .62) * levels[id] * (1 - wall * .67);
      const hz = 6900 * (1 - wall) ** 2 + 490;
      if (Math.abs(level - channel.level) > .003) { channel.gain.gain.setTargetAtTime(level, now, .16); channel.level = level; }
      if (Math.abs(hz - channel.hz) > 65) { channel.filter.frequency.setTargetAtTime(hz, now, .13); channel.hz = hz; }
    }
    if (this.fish && now > this.nextFish) {
      const angle = now * 1.37, wall = wallAmount(this.pos, this.room, 'outside');
      this.play(this.fish, { x: 9.5 + Math.sin(angle) * 2.25, y: 1.29, z: 5.1 + Math.cos(angle) * 2.08 }, .36 * (1 - .7 * wall), .96 + .14 * Math.sin(angle * 2.1), 1.9);
      if (this.dominant === 'pond') this.caption('fish', 'A fish breaks the surface', '鱼跃出水面', 13);
      this.nextFish = now + 6.3 + 2.4 * Math.sin(angle * 1.73);
    }
  }

  dispose() {
    this.disposed = true; this.events.abort();
    for (const source of this.voices) { source.stop(); source.disconnect(); }
    this.voices.clear();
    for (const { source, filter, gain, panner } of this.channels.values()) { source.stop(); source.disconnect(); filter.disconnect(); gain.disconnect(); panner?.disconnect(); }
    this.channels.clear(); this.steps.clear(); this.fish = undefined; this.master?.disconnect(); this.limiter?.disconnect();
    if (this.context?.state !== 'closed') void this.context?.close().catch(() => {});
  }
}
