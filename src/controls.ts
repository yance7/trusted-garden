import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCollision, controlKey, shortcut, groundHeightAt, type AppState, type Obstacle } from './state';
import { FieldPhysics, type FieldAction, type FieldMotion } from './physics';
import { stationById } from './stations';
import content from './content.json';

export const boardwalkEntry = { position: [13.2, 9.1] as const, look: [-1.5, 0] as const, pitch: -.053 };
const duration = { sample: 2.65, touch: 1.65 };
const zero = new T.Vector3(0, 1, 0);
const angleDifference = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const uiOwnsInput = () => {
  const guide = document.getElementById('fieldGuide');
  return document.body.classList.contains('site-menu-open') || !!document.querySelector('dialog[open], [aria-modal="true"]:not([hidden]).open') || !!(guide && !guide.hidden);
};

export class Controls {
  orbit: OrbitControls; camera: T.PerspectiveCamera; state: AppState;
  keys = new Set<string>(); position = new T.Vector3(0, 0, 9); yaw = 0; pitch = .04; speed = 0; touch = new T.Vector2();
  targetPosition = new T.Vector3(); targetLook = new T.Vector3(); transition = 0;
  private lookPointer: number | null = null; private lookX = 0; private lookY = 0;
  collision = createCollision([]); ray = new T.Raycaster(); solids: T.Object3D[] = []; ground: Obstacle[] = [];
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  readonly motion: FieldMotion = { facingYaw: 0, turnRate: 0, velocityX: 0, velocityZ: 0, grounded: true,
    action: null, actionProgress: 0, surfaceAt: (x, z) => this.physics?.surfaceAt(x, z)
      ?? { height: groundHeightAt(x, z, this.ground), surface: 'soil', normal: zero } };
  private physics?: FieldPhysics; private revision = 0; private baseFov: number; private settle = 0;
  private cut = true; private bobPhase = 0; private actionTime = 0;
  private station?: { eye: T.Vector3; screen: T.Vector3; home: T.Vector3 };
  private reachStep?: { x: number; z: number; returning: boolean; elapsed: number };
  private eye = new T.Vector3(); private forward = new T.Vector3(); private boom = new T.Vector3(); private desired = new T.Vector3();
  inputEnabled = false;
  private events = new AbortController();

  constructor(camera: T.PerspectiveCamera, canvas: HTMLCanvasElement, state: AppState, action: (name: string) => void) {
    this.camera = camera; this.baseFov = camera.fov; this.state = state;
    this.orbit = new OrbitControls(camera, canvas);
    this.orbit.enableDamping = true; this.orbit.dampingFactor = .09;
    this.orbit.maxPolarAngle = Math.PI * .48; this.orbit.minDistance = 1; this.orbit.maxDistance = 85;
    const options = { signal: this.events.signal };
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => this.reducedMotion = e.matches, options);
    this.orbit.addEventListener('start', () => this.transition = 0);
    canvas.addEventListener('keydown', e => {
      if (!this.inputEnabled || state.walkMode || uiOwnsInput() || e.ctrlKey || e.altKey || e.metaKey) return;
      const theta = e.key === 'ArrowLeft' ? -.07 : e.key === 'ArrowRight' ? .07 : 0;
      const phi = e.key === 'ArrowUp' ? -.06 : e.key === 'ArrowDown' ? .06 : 0;
      if (!theta && !phi) return;
      e.preventDefault(); this.transition = 0;
      const spherical = new T.Spherical().setFromVector3(this.camera.position.clone().sub(this.orbit.target));
      spherical.theta += theta; spherical.phi = T.MathUtils.clamp(spherical.phi + phi, .06, this.orbit.maxPolarAngle - .01);
      this.camera.position.copy(this.orbit.target).add(new T.Vector3().setFromSpherical(spherical));
      this.camera.lookAt(this.orbit.target); this.orbit.update();
    }, options);
    window.addEventListener('keydown', e => {
      if (!this.inputEnabled || e.defaultPrevented || e.isComposing || uiOwnsInput() || e.ctrlKey || e.altKey || e.metaKey ||
          (e.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"])')) return;
      const k = controlKey(e.code,e.key), command = shortcut(k,state);
      if (command === 'move') {
        e.preventDefault();
        if (!state.walkMode) action('take-control');
        this.keys.add(k);
        if (e.shiftKey) this.keys.add('shift');
        return;
      }
      if (!e.repeat && command) action(command);
      if (!state.walkMode && /^[1-8]$/.test(k)) action('view:' + Object.keys(content.views)[Number(k) - 1]);
    }, options);
    window.addEventListener('keyup', e => this.keys.delete(controlKey(e.code,e.key)), options);
    window.addEventListener('blur', () => this.clearInput(), options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clearInput(); }, options);
    canvas.addEventListener('pointerdown', e => {
      if (!state.walkMode || uiOwnsInput() || this.lookPointer !== null) return;
      this.lookPointer = e.pointerId; this.lookX = e.clientX; this.lookY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    }, options);
    const endLook = (e: PointerEvent) => { if (this.lookPointer === e.pointerId) this.lookPointer = null; };
    window.addEventListener('pointerup', endLook, options);
    canvas.addEventListener('pointercancel', endLook, options);
    canvas.addEventListener('lostpointercapture', endLook, options);
    window.addEventListener('pointermove', e => {
      const locked = document.pointerLockElement === canvas;
      if (!state.walkMode || (!locked && this.lookPointer !== e.pointerId) || uiOwnsInput()) return;
      const dx = locked ? e.movementX : e.clientX - this.lookX, dy = locked ? e.movementY : e.clientY - this.lookY;
      this.lookX = e.clientX; this.lookY = e.clientY;
      if (!dx && !dy) return;
      this.yaw -= dx * .003; this.pitch = T.MathUtils.clamp(this.pitch - dy * .003, -1.38, 1.15);
      this.leaveReadingPosition(); this.settle = 0;
    }, options);
    canvas.addEventListener('dblclick', () => {
      if (state.walkMode && !uiOwnsInput()) canvas.requestPointerLock?.()?.catch(() => {});
    }, options);
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) this.clearInput(); }, options);
    this.focus('overview', true);
  }

  async configure(boxes: Obstacle[], solids: T.Object3D[], ground: Obstacle[] = []) {
    this.collision = createCollision(boxes); this.solids = solids; this.ground = ground;
    const revision = ++this.revision;
    const physics = await FieldPhysics.create(boxes, ground);
    if (revision !== this.revision) { physics.dispose(); return; }
    this.physics?.dispose(); this.physics = physics;
    physics.place(this.position.x, this.position.z);
    this.position.copy(physics.position);
  }

  clearInput() {
    this.keys.clear(); this.lookPointer = null; this.touch.set(0, 0);
    this.speed = this.motion.velocityX = this.motion.velocityZ = this.motion.turnRate = 0;
    this.physics?.stop();
  }

  private fov(fov: number) {
    if (Math.abs(this.camera.fov - fov) < .001) return;
    this.camera.fov = fov; this.camera.updateProjectionMatrix();
  }

  focus(view: string, immediate = false) {
    const v = (content.views as Record<string, { eye: number[]; target: number[] }>)[view];
    if (!v) return;
    this.setWalk(false); this.fov(this.baseFov); this.state.view = view;
    this.targetPosition.fromArray(v.eye); this.targetLook.fromArray(v.target); this.transition = 1;
    if (immediate || this.reducedMotion) {
      this.camera.position.copy(this.targetPosition); this.orbit.target.copy(this.targetLook); this.transition = 0;
    }
    this.orbit.update();
  }

  previewBoardwalk() {
    this.setWalk(false); this.fov(63);
    const [x, z] = boardwalkEntry.position, h = this.motion.surfaceAt(x, z).height;
    this.camera.position.set(x, h + 1.61, z);
    const [tx, tz] = boardwalkEntry.look;
    this.orbit.target.set(tx, h + 1.61 + Math.tan(boardwalkEntry.pitch) * Math.hypot(tx - x, tz - z), tz);
    this.camera.lookAt(this.orbit.target); this.orbit.update();
  }

  enterBoardwalk() {
    this.setPerson('first');
    const reached = this.approach(boardwalkEntry.position, boardwalkEntry.look, boardwalkEntry.pitch);
    this.settle = this.reducedMotion ? 0 : 1;
    return reached;
  }

  approach(position: readonly [number, number], look: readonly [number, number], pitch = -.11, targetHeight?: number) {
    const [x, z] = position;
    if (this.physics) {
      if (!this.physics.place(x, z)) return false;
      this.position.copy(this.physics.position);
    } else {
      if (!this.collision.isFree(x, z)) return false;
      this.position.set(x, groundHeightAt(x, z, this.ground), z);
    }
    this.setWalk(true);
    this.yaw = Math.atan2(x - look[0], z - look[1]);
    if (targetHeight !== undefined) {
      const height = targetHeight - Math.tan(pitch) * Math.hypot(look[0] - x, look[1] - z);
      this.station = { eye: new T.Vector3(x, height, z), screen: new T.Vector3(look[0], targetHeight, look[1]), home: this.position.clone() };
      this.motion.readingPanel = this.state.person === 'first';
    }
    this.pitch = T.MathUtils.clamp(pitch, -1.38, 1.15);
    this.motion.facingYaw = this.yaw; this.cut = true;
    this.updateCamera(0);
    return true;
  }

  private leaveReadingPosition() {
    this.station = this.reachStep = undefined;
    this.motion.touchTarget = undefined; this.motion.readingPanel = false;
  }

  perform(action: FieldAction) {
    if (!this.state.walkMode) return false;
    this.clearInput();
    if (action === 'sample' && this.station) this.leaveReadingPosition();
    this.motion.action = action; this.motion.actionProgress = this.actionTime = 0;
    if (action === 'touch' && this.station && this.state.person === 'third') {
      // The high wall displays share the reachable operator touchscreen on the console below.
      const consoleFace = stationById('control')?.position;
      const target = this.station.screen.y > 2.02 && consoleFace ? new T.Vector3(...consoleFace) : this.station.screen;
      const distance = Math.max(.001, Math.hypot(target.x - this.position.x, target.z - this.position.z));
      const dx = (target.x - this.position.x) / distance, dz = (target.z - this.position.z) / distance;
      const shoulder = this.position.y + 1.36;
      const reach = T.MathUtils.clamp(Math.sqrt(Math.max(0, .53 ** 2 - (target.y - shoulder) ** 2)), .29, .51);
      this.reachStep = { x: target.x - dx * reach - dz * .12, z: target.z - dz * reach + dx * .12, returning: false, elapsed: 0 };
      this.motion.touchTarget = target; this.motion.action = null;
    }
    return true;
  }

  followResearcher(person: AppState['person']) {
    if (!this.state.walkMode) {
      this.camera.getWorldDirection(this.forward);
      if (Math.hypot(this.forward.x,this.forward.z) > .01) this.yaw = Math.atan2(-this.forward.x,-this.forward.z);
      this.pitch = T.MathUtils.clamp(Math.asin(this.forward.y),-.24,.28);
      this.motion.facingYaw = this.yaw;
      this.state.cinematic = false;
      this.setWalk(true);
    }
    this.setPerson(person);
  }

  setWalk(value: boolean) {
    const previous = this.state.walkMode;
    this.state.walkMode = value; this.orbit.enabled = !value; this.clearInput(); this.transition = this.settle = 0;
    this.motion.action = null; this.motion.actionProgress = this.actionTime = 0;
    this.leaveReadingPosition();
    this.cut = true;
    if (value) { this.state.tour = false; this.orbit.autoRotate = false; }
    else {
      if (document.pointerLockElement) document.exitPointerLock?.();
      if (previous) {
        this.orbit.target.copy(this.position).addScaledVector(zero, 1.13);
        this.camera.position.set(this.position.x + Math.sin(this.yaw) * 4.5,
          this.position.y + 3.05, this.position.z + Math.cos(this.yaw) * 4.5);
        this.fov(this.baseFov);
        this.orbit.update();
      }
    }
  }

  setPerson(person: 'first' | 'third') {
    this.state.person = person; this.cut = true;
    if (person === 'first' && this.station && (this.reachStep || this.motion.touchTarget)) {
      this.leaveReadingPosition();
      this.motion.action = null;
    }
    this.motion.readingPanel = !!this.station && person === 'first';
    if (this.state.walkMode) this.updateCamera(0);
  }
  setTouch(x: number, y: number) { this.touch.set(T.MathUtils.clamp(x, -1, 1), T.MathUtils.clamp(y, -1, 1)); }

  private updateCamera(dt: number) {
    const first = this.state.person === 'first', sample = this.motion.action === 'sample';
    if (first && this.station && !sample) {
      this.fov(63);this.camera.position.copy(this.station.eye);this.camera.lookAt(this.station.screen);this.cut = false;
      return;
    }
    const gesture = this.motion.action ? Math.sin(Math.PI * this.motion.actionProgress) ** 2 : 0;
    const eyeHeight = 1.61 - gesture * (sample ? .47 : .075);
    const pitch = this.pitch - (first ? gesture * (sample ? .52 : .14) : 0);
    this.eye.set(this.position.x, this.position.y + eyeHeight, this.position.z);
    this.forward.set(-Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch));
    this.fov(first ? 63 : 53);
    if (first) {
      this.bobPhase += dt * this.speed * 5.1;
      const bob = this.reducedMotion ? 0 : Math.sin(this.bobPhase) * Math.min(.010, this.speed * .004);
      this.eye.y += bob + .095 * this.settle;
      this.eye.x -= .085 * Math.sin(this.yaw); this.eye.z -= .085 * Math.cos(this.yaw);
      this.camera.position.copy(this.eye).addScaledVector(this.forward, -.14 * this.settle);
      this.camera.lookAt(this.desired.copy(this.camera.position).add(this.forward));
    } else {
      this.eye.y -= .30;
      this.desired.copy(this.eye).addScaledVector(this.forward, -3.45);
      this.desired.x += Math.cos(this.yaw) * .37; this.desired.z -= Math.sin(this.yaw) * .37;
      this.desired.y += .53;
      this.boom.subVectors(this.desired, this.eye);
      const distance = this.boom.length(); this.boom.normalize();
      let available = distance;
      if (this.physics) available = this.physics.cameraDistance(this.eye, this.boom, distance);
      else if (this.solids.length) {
        this.ray.set(this.eye, this.boom); this.ray.far = distance;
        const hit = this.ray.intersectObjects(this.solids, false)[0];
        if (hit) available = Math.max(.18, hit.distance - .18);
      }
      this.desired.copy(this.eye).addScaledVector(this.boom, available);
      if (this.cut || available < distance - .03) this.camera.position.copy(this.desired);
      else this.camera.position.lerp(this.desired, 1 - Math.exp(-dt * 11));
      this.camera.lookAt(this.desired.copy(this.eye).addScaledVector(this.forward, .38));
    }
    this.cut = false;
  }

  update(dt: number, elapsed = dt) {
    if (!this.state.walkMode) {
      if (this.transition) {
        const a = 1 - Math.exp(-dt * 5); this.camera.position.lerp(this.targetPosition, a); this.orbit.target.lerp(this.targetLook, a);
        if (this.camera.position.distanceToSquared(this.targetPosition) < .002) this.transition = 0;
      }
      this.orbit.autoRotate = this.state.cinematic && !this.reducedMotion;
      this.orbit.autoRotateSpeed = .35; this.orbit.update(dt); this.speed = 0;
      return;
    }
    if ((this.keys.size || this.touch.lengthSq() || this.lookPointer !== null || (this.speed > .025 && !this.reachStep)) && uiOwnsInput()) this.clearInput();
    let f = Number(this.keys.has('w') || this.keys.has('arrowup')) - Number(this.keys.has('s') || this.keys.has('arrowdown')) + this.touch.y;
    let side = Number(this.keys.has('d') || this.keys.has('arrowright')) - Number(this.keys.has('a') || this.keys.has('arrowleft')) + this.touch.x;
    if (Math.hypot(f, side) > .10 && this.station) this.leaveReadingPosition();
    if (this.motion.action) {
      const length=duration[this.motion.action];
      const previousFrame=this.actionTime;
      this.actionTime += elapsed;
      // Keep the point of contact visible for one frame even if a slow renderer misses the entire reach.
      const contactTime=length*.5;
      const poseTime=previousFrame<contactTime && this.actionTime>=contactTime ? contactTime : this.actionTime;
      this.motion.actionProgress = Math.min(1, poseTime / length);
      if (this.motion.actionProgress >= 1 || Math.hypot(f, side) > .22) {
        if (this.motion.action === 'touch' && this.motion.touchTarget && this.station && this.state.person === 'third') {
          this.reachStep = { x: this.station.home.x, z: this.station.home.z, returning: true, elapsed: 0 };
        }
        this.motion.action = null;
      }
    }
    const length = Math.hypot(f, side);
    if (length > 1) { f /= length; side /= length; }
    const pace = this.keys.has('shift') ? 4.15 : 1.72;
    let vx = (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * side) * pace;
    let vz = (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * side) * pace;
    if (this.reachStep) {
      const step = this.reachStep, dx = step.x - this.position.x, dz = step.z - this.position.z;
      const distance = Math.hypot(dx, dz); step.elapsed += dt;
      if (distance < .038 || step.elapsed > 2.4) {
        this.reachStep = undefined;
        if (!step.returning) { this.motion.action = 'touch'; this.actionTime = this.motion.actionProgress = 0; }
      } else { const rate = Math.min(1.30, distance * 5) / distance; vx = dx * rate; vz = dz * rate; }
    }
    if (this.physics) {
      this.physics.move(dt, vx, vz);
      this.physics.interpolate(this.position);
      this.motion.velocityX = this.physics.velocityX; this.motion.velocityZ = this.physics.velocityZ;
      this.motion.grounded = this.physics.grounded;
    } else {
      const [x, z] = this.collision.resolve(this.position.x, this.position.z, vx * dt, vz * dt);
      this.motion.velocityX = (x - this.position.x) / Math.max(.001, dt); this.motion.velocityZ = (z - this.position.z) / Math.max(.001, dt);
      this.position.set(x, groundHeightAt(x, z, this.ground), z);
    }
    this.speed = Math.hypot(this.motion.velocityX, this.motion.velocityZ);
    const movingThird = this.state.person === 'third' && this.speed > .22;
    const facing = movingThird ? Math.atan2(-this.motion.velocityX, -this.motion.velocityZ) : this.yaw;
    const turn = angleDifference(facing, this.motion.facingYaw) * (1 - Math.exp(-dt * (movingThird ? 11 : 16)));
    this.motion.facingYaw += turn; this.motion.turnRate = turn / Math.max(.001, dt);
    this.settle = length > .05 ? 0 : Math.max(0, this.settle - dt * 1.1);
    this.updateCamera(dt);
  }

  dispose() {
    this.revision++; this.events.abort(); this.orbit.dispose(); this.physics?.dispose(); this.physics = undefined;
  }
}
