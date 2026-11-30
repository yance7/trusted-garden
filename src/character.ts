import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { readAsset } from './network.ts';
import type { FieldMotion, FootContact, GroundSample } from './physics.ts';

const down = new T.Vector3(0, -1, 0), up = new T.Vector3(0, 1, 0);
const soleToAnkle = .087;
function wovenFabric() {
  const size = 64, color = new Uint8Array(size * size * 4), normal = new Uint8Array(color.length);
  const relief = (x: number, y: number) => {
    const warp = Math.sin(x * Math.PI / 2), weft = Math.sin(y * Math.PI / 2);
    return warp * (.6 + .4 * weft) + .55 * weft + .3 * Math.cos(x * Math.PI / 8 + y * Math.PI / 16);
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = (y * size + x) * 4, tint = 235 + 8 * relief(x, y);
    color.set([tint, tint, tint, 255], index);
    normal.set([128 - 19 * (relief(x + 1, y) - relief(x - 1, y)), 128 - 19 * (relief(x, y + 1) - relief(x, y - 1)), 251, 255], index);
  }
  const weave = new T.DataTexture(color, size, size), bump = new T.DataTexture(normal, size, size);
  weave.colorSpace = T.SRGBColorSpace;
  for (const texture of [weave, bump]) {
    texture.wrapS = texture.wrapT = T.RepeatWrapping; texture.repeat.set(4, 5);
    texture.generateMipmaps = true; texture.minFilter = T.LinearMipmapLinearFilter; texture.magFilter = T.LinearFilter; texture.needsUpdate = true;
  }
  return { weave, bump };
}
type Activity = 'idle' | 'start' | 'walk' | 'run' | 'turn' | 'crouch-sample' | 'touch';
interface Foot {
  side: 'left' | 'right'; sign: number; hip: T.Bone; knee: T.Bone; ankle?: T.Bone;
  thigh: number; shin: number; planted: boolean; sole: T.Vector3; liftOff: T.Vector3; ground: GroundSample;
}

export class Character {
  readonly root: T.Group; readonly bones: Record<string, T.Bone> = {}; readonly meshes: T.SkinnedMesh[] = [];
  phase = 0; first = false; activity: Activity = 'idle';
  onFootstep?: (contact: FootContact) => void;
  private mixer: T.AnimationMixer; private actions = new Map<Activity, T.AnimationAction>(); private feet: Foot[] = [];
  private last = new T.Vector3(Infinity, Infinity, Infinity); private moving = false; private startTime = 1;
  private hipWorld = new T.Vector3(); private target = new T.Vector3(); private leg = new T.Vector3(); private pole = new T.Vector3();
  private kneePoint = new T.Vector3(); private landing = new T.Vector3(); private normal = new T.Vector3();
  private joint = new T.Quaternion(); private inverse = new T.Quaternion(); private soleRotation = new T.Quaternion();
  private upperArm = new T.Quaternion(); private forearm = new T.Quaternion(); private wristRest = new T.Quaternion();
  private neutralGround: GroundSample = { height: 0, normal: up, surface: 'soil' };
  private fabric = wovenFabric();

  constructor(root: T.Group, clips: T.AnimationClip[] = root.animations) {
    this.root = root;
    root.traverse(object => {
      if (object instanceof T.Bone) this.bones[object.name] = object;
      if (object instanceof T.SkinnedMesh) {
        this.meshes.push(object);
        object.castShadow = object.receiveShadow = true;
        // The sample gesture extends beyond the bind-pose bounds.
        object.frustumCulled = false;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (material instanceof T.MeshStandardMaterial && /technical-jacket|work-trousers|safety-vest/i.test(material.name)) {
            material.map = this.fabric.weave; material.normalMap = this.fabric.bump;
            material.normalScale.setScalar(.46); material.needsUpdate = true;
          }
        }
      }
    });
    this.mixer = new T.AnimationMixer(root);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      action.play(); action.paused = true; action.setEffectiveWeight(0);
      this.actions.set(clip.name as Activity, action);
    }
    for (const [side, suffix, sign] of [['left', 'L', 1], ['right', 'R', -1]] as const) {
      const hip = this.bones['hip' + suffix], knee = this.bones['knee' + suffix], ankle = this.bones['ankle' + suffix];
      if (hip && knee) this.feet.push({ side, sign, hip, knee, ankle, thigh: knee.position.length(), shin: ankle?.position.length() ?? .354,
        planted: true, sole: new T.Vector3(), liftOff: new T.Vector3(), ground: this.neutralGround });
    }
  }

  static async load() {
    const base = new URL('assets/', document.baseURI);
    const bytes = await readAsset(new URL('researcher-v0.8-hd.glb', base).href);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, base.href);
    return new Character(gltf.scene, gltf.animations);
  }

  private pose(time: number, dt: number, speed: number, turnRate: number, motion?: FieldMotion) {
    const moving = speed > .13;
    this.startTime = moving && !this.moving ? 0 : this.startTime + dt;
    this.moving = moving;
    const pace = T.MathUtils.smoothstep(speed, .08, .65);
    const running = T.MathUtils.smoothstep(speed, 2.1, 3.65);
    const starting = moving ? 1 - T.MathUtils.smoothstep(this.startTime, .07, .35) : 0;
    const turning = (1 - pace) * T.MathUtils.smoothstep(Math.abs(turnRate), .3, 1.65);
    const progress = motion?.actionProgress ?? 0;
    const performing = motion?.action ? T.MathUtils.smoothstep(progress, 0, .065) * (1 - T.MathUtils.smoothstep(progress, .93, 1)) : 0;
    const weights: Record<Activity, number> = {
      idle: (1 - pace - turning) * (1 - performing), start: pace * starting * (1 - performing),
      walk: pace * (1 - starting) * (1 - running) * (1 - performing), run: pace * (1 - starting) * running * (1 - performing),
      turn: turning * (1 - performing), 'crouch-sample': motion?.action === 'sample' ? performing : 0,
      touch: motion?.action === 'touch' ? performing : 0
    };
    this.activity = 'idle';
    for (const [name, action] of this.actions) {
      if (weights[name] > weights[this.activity]) this.activity = name;
      const duration = action.getClip().duration;
      let fraction = this.phase;
      if (name === 'idle') fraction = (time / duration) % 1;
      if (name === 'start') fraction = Math.min(1, this.startTime / duration);
      if (name === 'turn' && turnRate < 0) fraction = 1 - this.phase;
      if (name === 'crouch-sample' || name === 'touch') fraction = progress;
      action.time = Math.min(duration - .00001, Math.max(0, fraction * duration));
      action.setEffectiveWeight(weights[name]);
    }
    this.mixer.update(0);
  }

  private solveLeg(foot: Foot) {
    const { hip, knee, ankle, thigh, shin, sole } = foot;
    // Solve in the pelvis frame. The projected forward pole keeps both knees flexing toward the toes.
    const pelvis = hip.parent!;
    this.target.copy(sole); this.target.y += soleToAnkle;
    pelvis.worldToLocal(this.target).sub(hip.position);
    const length = T.MathUtils.clamp(this.target.length(), Math.abs(thigh - shin) + .001, thigh + shin - .0001);
    this.leg.copy(this.target).normalize(); this.target.copy(this.leg).multiplyScalar(length);
    this.pole.set(0, 0, 1).addScaledVector(this.leg, -this.leg.z).normalize();
    const along = (thigh * thigh - shin * shin + length * length) / (2 * length);
    this.kneePoint.copy(this.leg).multiplyScalar(along).addScaledVector(this.pole, Math.sqrt(Math.max(0, thigh * thigh - along * along)));
    hip.quaternion.setFromUnitVectors(down, this.leg.copy(this.kneePoint).normalize());
    this.leg.subVectors(this.target, this.kneePoint).normalize().applyQuaternion(this.inverse.copy(hip.quaternion).invert());
    knee.quaternion.setFromUnitVectors(down, this.leg);
    if (ankle) {
      pelvis.getWorldQuaternion(this.joint).multiply(hip.quaternion).multiply(knee.quaternion);
      this.normal.copy(foot.ground.normal).normalize();
      this.soleRotation.setFromUnitVectors(up, this.normal).multiply(this.root.quaternion);
      ankle.quaternion.copy(this.joint.invert()).multiply(this.soleRotation);
    }
  }

  private alignHand(motion: FieldMotion) {
    if (motion.action !== 'touch' || !motion.touchTarget) return;
    const progress = motion.actionProgress;
    const weight = T.MathUtils.smoothstep(progress, .23, .46) * (1 - T.MathUtils.smoothstep(progress, .65, .87));
    const shoulder = this.bones.shoulderL, elbow = this.bones.elbowL, wrist = this.bones.wristL;
    if (weight <= 0 || !shoulder || !elbow || !wrist) return;
    const upperLength = elbow.position.length(), lowerLength = wrist.position.length() + .098;
    this.target.copy(motion.touchTarget);
    shoulder.parent!.worldToLocal(this.target).sub(shoulder.position);
    const length = T.MathUtils.clamp(this.target.length(), .08, upperLength + lowerLength - .001);
    this.leg.copy(this.target).normalize(); this.target.copy(this.leg).multiplyScalar(length);
    this.pole.set(.85, -.54, -.18);
    this.pole.addScaledVector(this.leg, -this.pole.dot(this.leg)).normalize();
    const along = (upperLength ** 2 - lowerLength ** 2 + length ** 2) / (2 * length);
    this.kneePoint.copy(this.leg).multiplyScalar(along).addScaledVector(this.pole, Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)));
    this.upperArm.setFromUnitVectors(down, this.leg.copy(this.kneePoint).normalize());
    this.leg.subVectors(this.target, this.kneePoint).normalize().applyQuaternion(this.inverse.copy(this.upperArm).invert());
    this.forearm.setFromUnitVectors(down, this.leg);
    shoulder.quaternion.slerp(this.upperArm, weight); elbow.quaternion.slerp(this.forearm, weight);
    wrist.quaternion.slerp(this.wristRest, weight);
  }

  update(position: T.Vector3, yaw: number, speed: number, dt: number, first: boolean, time: number, motion?: FieldMotion) {
    const facing = motion?.facingYaw ?? yaw, turnRate = motion?.turnRate ?? 0;
    const run = T.MathUtils.smoothstep(speed, 2.1, 3.7), stride = T.MathUtils.lerp(1.22, 1.95, run);
    const pivoting = speed < .13 && Math.abs(turnRate) > .35;
    const stepping = (speed > .13 || pivoting) && !motion?.action;
    const teleported = this.last.distanceToSquared(position) > .8 * .8;
    const rate = pivoting ? Math.min(1.7, Math.abs(turnRate) * .72) : speed / stride;
    if (stepping) this.phase = (this.phase + rate * dt) % 1;
    this.last.copy(position);
    this.root.position.copy(position); this.root.position.y -= .036;
    this.root.rotation.y = facing + Math.PI;
    this.pose(time, dt, speed, turnRate, motion);
    this.first = first;
    for (const mesh of this.meshes) mesh.visible = !(first && motion?.readingPanel);
    if (this.bones.neck) this.bones.neck.scale.setScalar(first ? .001 : 1);
    this.root.updateWorldMatrix(true, true);
    this.neutralGround.height = position.y;
    const stance = T.MathUtils.lerp(.55, .395, run);
    const vx = motion?.velocityX ?? -Math.sin(yaw) * speed, vz = motion?.velocityZ ?? -Math.cos(yaw) * speed;
    const directionLength = Math.max(.03, Math.hypot(vx, vz));
    const lead = pivoting ? 0 : Math.min(1, speed / .9) * stride * stance * .48;
    let lowerPelvis = 0;
    for (const foot of this.feet) {
      const phase = (this.phase + (foot.side === 'left' ? 0 : .5)) % 1;
      const lateral = foot.sign * .111, sin = Math.sin(this.root.rotation.y), cos = Math.cos(this.root.rotation.y);
      this.landing.set(position.x + lateral * cos + vx / directionLength * lead, position.y,
        position.z - lateral * sin + vz / directionLength * lead);
      const grounded = motion?.grounded ?? true;
      const planted = !stepping || phase < stance;
      const hit = !teleported && stepping && planted && !foot.planted && grounded;
      if (teleported || hit) {
        foot.sole.copy(this.landing);
        if (teleported) foot.liftOff.copy(this.landing);
      }
      else if (!stepping) foot.sole.lerp(this.landing, 1 - Math.exp(-dt * 12));
      else if (!planted) {
        if (foot.planted) foot.liftOff.copy(foot.sole);
        const swing = (phase - stance) / (1 - stance);
        foot.sole.lerpVectors(foot.liftOff, this.landing, T.MathUtils.smoothstep(swing, 0, 1));
      }
      foot.planted = planted;
      foot.ground = motion?.surfaceAt(foot.sole.x, foot.sole.z) ?? this.neutralGround;
      const clearance = planted ? 0 : Math.sin(Math.PI * (phase - stance) / (1 - stance)) * (.085 + run * .095);
      foot.sole.y = (grounded ? foot.ground.height : Math.max(position.y - .04, foot.ground.height)) + clearance;
      if (hit) this.onFootstep?.({ side: foot.side, surface: foot.ground.surface,
        position: { x: foot.sole.x, y: foot.sole.y, z: foot.sole.z }, strength: .48 + run * .46 });
      foot.hip.getWorldPosition(this.hipWorld);
      const horizontal = (this.hipWorld.x - foot.sole.x) ** 2 + (this.hipWorld.z - foot.sole.z) ** 2;
      const reach = foot.thigh + foot.shin - .002;
      lowerPelvis = Math.max(lowerPelvis, this.hipWorld.y - foot.sole.y - soleToAnkle - Math.sqrt(Math.max(.02, reach * reach - horizontal)));
    }
    if (this.bones.hips && lowerPelvis > 0) {
      this.bones.hips.position.y -= Math.min(.21, lowerPelvis);
      this.bones.hips.updateWorldMatrix(false, true);
    }
    for (const foot of this.feet) this.solveLeg(foot);
    if (motion?.touchTarget) this.alignHand(motion);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.fabric.weave.dispose(); this.fabric.bump.dispose();
    const materials = new Set<T.Material>();
    for (const mesh of this.meshes) {
      mesh.geometry.dispose(); mesh.skeleton.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    }
    for (const material of materials) material.dispose();
  }
}
