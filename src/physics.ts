import type RAPIER from '@dimforge/rapier3d-compat';
import type { Obstacle } from './state.ts';

export type Surface = 'wood' | 'soil' | 'concrete';
export interface Point3 { x: number; y: number; z: number }
export interface GroundSample { height: number; normal: Point3; surface: Surface }
export interface FootContact { side: 'left' | 'right'; surface: Surface; position: Point3; strength: number }
export type FieldAction = 'sample' | 'touch';
export interface FieldMotion {
  facingYaw: number; turnRate: number; velocityX: number; velocityZ: number; grounded: boolean;
  action: FieldAction | null; actionProgress: number;
  touchTarget?: Point3;
  readingPanel?: boolean;
  surfaceAt(x: number, z: number): GroundSample;
}

const fixedStep = 1 / 60;
const radius = .245, halfHeight = .595, skin = .012, centerHeight = radius + halfHeight + skin;
const identity = { x: 0, y: 0, z: 0, w: 1 };
const up = { x: 0, y: 1, z: 0 };
let library: Promise<typeof RAPIER> | undefined;

function loadPhysics() {
  if (!library) library = import('@dimforge/rapier3d-compat').then(async module => {
    const rapier = module.default;
    await rapier.init();
    return rapier;
  }).catch(error => { library = undefined; throw error; });
  return library;
}

function materialUnderfoot(name = ''): Surface {
  if (/boardwalk|deck|wood|plank|timber|footboard/i.test(name)) return 'wood';
  if (/meadow|soil|rice|berm|grass|row_|earth|mud/i.test(name)) return 'soil';
  return 'concrete';
}

/** A fixed-step Rapier world. Public positions refer to soles, independent of capsule height. */
export class FieldPhysics {
  readonly position: Point3 = { x: 0, y: 0, z: 9 };
  velocityX = 0; velocityZ = 0; grounded = true;
  private accelerationX = 0; private accelerationZ = 0; private fallSpeed = 0; private accumulator = 0;
  private previous: Point3 = { x: 0, y: 0, z: 9 };
  private world: RAPIER.World; private controller: RAPIER.KinematicCharacterController;
  private body: RAPIER.RigidBody; private capsule: RAPIER.Collider;
  private boom: RAPIER.Ball; private ray: RAPIER.Ray;
  private floors = new Map<number, Surface>();
  private floorOnly = (collider: RAPIER.Collider) => this.floors.has(collider.handle);
  private barrierOnly = (collider: RAPIER.Collider) => !this.floors.has(collider.handle);

  static async create(obstacles: Obstacle[], surfaces: Obstacle[]) {
    return new FieldPhysics(await loadPhysics(), obstacles, surfaces);
  }

  private constructor(rapier: typeof RAPIER, obstacles: Obstacle[], surfaces: Obstacle[]) {
    const world = this.world = new rapier.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = fixedStep;
    const box = (x: number, y: number, z: number, width: number, height: number, depth: number) =>
      world.createCollider(rapier.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, y, z));
    this.floors.set(box(0, -.32, 0, 60, .64, 48).handle, 'soil');
    for (const { min, max, name } of surfaces) {
      if (max[0] <= min[0] || max[2] <= min[2] || max[1] <= 0) continue;
      const base = Math.min(-.04, min[1]);
      const floor = box((min[0] + max[0]) / 2, (base + max[1]) / 2, (min[2] + max[2]) / 2,
        max[0] - min[0], max[1] - base, max[2] - min[2]);
      this.floors.set(floor.handle, materialUnderfoot(name));
    }
    for (const { min, max, name } of obstacles) {
      const width = max[0] - min[0], height = max[1] - min[1], depth = max[2] - min[2];
      if (Math.min(width, height, depth) <= 0) continue;
      const x = (min[0] + max[0]) / 2, y = (min[1] + max[1]) / 2, z = (min[2] + max[2]) / 2;
      if (name === 'Pond_Tank') world.createCollider(rapier.ColliderDesc.cylinder(height / 2, width / 2).setTranslation(x, y, z));
      else box(x, y, z, width, height, depth);
    }
    box(-22, 2, 0, .5, 6, 38); box(21.5, 2, 0, .5, 6, 38);
    box(0, 2, -16.5, 48, 6, .5); box(0, 2, 17, 48, 6, .5);
    this.body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0, centerHeight, 9));
    this.capsule = world.createCollider(rapier.ColliderDesc.capsule(halfHeight, radius), this.body);
    this.boom = new rapier.Ball(.12);
    this.ray = new rapier.Ray({ x: 0, y: 3, z: 0 }, { x: 0, y: -1, z: 0 });
    this.controller = world.createCharacterController(skin);
    this.controller.enableAutostep(.46, .15, false);
    this.controller.enableSnapToGround(.46);
    this.controller.setMaxSlopeClimbAngle(.82);
    this.controller.setMinSlopeSlideAngle(.94);
    world.updateSceneQueries();
    this.place(0, 9);
  }

  surfaceAt(x: number, z: number): GroundSample {
    this.ray.origin.x = x; this.ray.origin.z = z;
    const hit = this.world.castRayAndGetNormal(this.ray, 5, false, undefined, undefined, this.capsule, undefined, this.floorOnly);
    return hit ? { height: this.ray.origin.y - hit.toi, normal: hit.normal, surface: this.floors.get(hit.collider.handle)! }
      : { height: 0, normal: up, surface: 'soil' };
  }

  /** Choose the nearest free landing if the requested station sits against a wall or instrument. */
  place(x: number, z: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const attempt = (px: number, pz: number) => {
      if (px < -21.5 || px > 21 || pz < -16 || pz > 16.5) return false;
      const height = this.surfaceAt(px, pz).height;
      const center = { x: px, y: height + centerHeight, z: pz };
      if (this.world.intersectionWithShape(center, identity, this.capsule.shape, undefined, undefined, this.capsule, undefined, this.barrierOnly)) return false;
      this.body.setTranslation(center, true);
      this.body.setNextKinematicTranslation(center);
      this.world.propagateModifiedBodyPositionsToColliders();
      this.world.updateSceneQueries();
      Object.assign(this.position, { x: px, y: height, z: pz });
      Object.assign(this.previous, this.position);
      this.stop();
      this.grounded = true;
      return true;
    };
    if (attempt(x, z)) return true;
    for (let ring = 1; ring <= 8; ring++) {
      for (let spoke = 0; spoke < 16; spoke++) {
        const angle = spoke * Math.PI / 8;
        if (attempt(x + Math.cos(angle) * ring * .25, z + Math.sin(angle) * ring * .25)) return true;
      }
    }
    return false;
  }

  stop() {
    this.accelerationX = this.accelerationZ = this.velocityX = this.velocityZ = this.accumulator = this.fallSpeed = 0;
    Object.assign(this.previous, this.position);
  }

  move(dt: number, targetX: number, targetZ: number) {
    this.accumulator += Math.max(0, Math.min(.16, dt));
    while (this.accumulator + 1e-9 >= fixedStep) {
      this.accumulator -= fixedStep;
      const response = 1 - Math.exp(-fixedStep * (targetX || targetZ ? 13 : 23));
      this.accelerationX += (targetX - this.accelerationX) * response;
      this.accelerationZ += (targetZ - this.accelerationZ) * response;
      // A small downward bias keeps ground contact without defeating the capsule's autostep sweep.
      this.fallSpeed = this.grounded ? -.18 : Math.max(-8, this.fallSpeed - 9.81 * fixedStep);
      this.controller.computeColliderMovement(this.capsule, {
        x: this.accelerationX * fixedStep, y: this.fallSpeed * fixedStep, z: this.accelerationZ * fixedStep
      });
      const delta = this.controller.computedMovement(), center = this.body.translation();
      this.body.setNextKinematicTranslation({ x: center.x + delta.x, y: center.y + delta.y, z: center.z + delta.z });
      this.world.step();
      const result = this.body.translation();
      Object.assign(this.previous, this.position);
      this.position.x = result.x; this.position.y = result.y - centerHeight; this.position.z = result.z;
      this.velocityX = delta.x / fixedStep; this.velocityZ = delta.z / fixedStep;
      this.grounded = this.controller.computedGrounded();
    }
    return this.position;
  }

  interpolate(target: Point3) {
    const phase = Math.max(0, Math.min(1, this.accumulator / fixedStep));
    target.x = this.previous.x + (this.position.x - this.previous.x) * phase;
    target.y = this.previous.y + (this.position.y - this.previous.y) * phase;
    target.z = this.previous.z + (this.position.z - this.previous.z) * phase;
  }

  cameraDistance(origin: Point3, direction: Point3, desiredDistance: number) {
    const hit = this.world.castShape(origin, identity, direction, this.boom, desiredDistance, true, undefined, undefined, this.capsule);
    return hit ? Math.max(.18, hit.toi - .045) : desiredDistance;
  }

  dispose() { this.world.free(); }
}
