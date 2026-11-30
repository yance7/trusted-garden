import * as T from 'three';

export function fieldRandom(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

/** Indexed plant surfaces share one vertex-colour material across leaf, stem, hull and flower. */
export class FieldGeometry {
  private positions: number[] = [];
  private colors: number[] = [];
  private texcoords: number[] = [];
  private bladeSurface: number[] = [];
  private indices: number[] = [];
  private tint = new T.Color();

  vertex(p: T.Vector3, color: number, shade = 1, u = 0, v = 0, blade = 0) {
    const index = this.positions.length / 3;
    this.positions.push(p.x, p.y, p.z);
    this.tint.setHex(color);
    this.colors.push(this.tint.r * shade, this.tint.g * shade, this.tint.b * shade);
    this.texcoords.push(u, v);
    this.bladeSurface.push(blade);
    return index;
  }
  face(a: number, b: number, c: number) { this.indices.push(a, b, c); }

  stem(path: T.Vector3[], widths: number[], color: number, sides = 4) {
    const first = this.positions.length / 3;
    const direction = path[path.length - 1].clone().sub(path[0]).normalize();
    const across = new T.Vector3().crossVectors(direction, Math.abs(direction.y) > .93 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0)).normalize();
    const depth = new T.Vector3().crossVectors(direction, across).normalize();
    const point = new T.Vector3();
    path.forEach((center, j) => {
      for (let k = 0; k < sides; k++) {
        const angle = k * Math.PI * 2 / sides;
        point.copy(center).addScaledVector(across, Math.cos(angle) * widths[j]).addScaledVector(depth, Math.sin(angle) * widths[j]);
        this.vertex(point, color, .84 + .14 * j / (path.length - 1), k / sides, j / (path.length - 1));
        if (j === 0) continue;
        const a = first + (j - 1) * sides + k, b = first + (j - 1) * sides + (k + 1) % sides;
        this.face(a, b, a + sides); this.face(b, b + sides, a + sides);
      }
    });
  }

  /** Folded blade with a raised midrib, a changing cross-section and a weighted tip. */
  leaf(start: T.Vector3, heading: number, reach: number, rise: number, droop: number, halfWidth: number, color: number, segments = 7, twist = .22) {
    const first = this.positions.length / 3;
    const side = new T.Vector3(-Math.sin(heading), 0, Math.cos(heading));
    const along = new T.Vector3(Math.cos(heading), 0, Math.sin(heading));
    const point = new T.Vector3(), axis = new T.Vector3(), columns=halfWidth>.022?5:3;
    for (let j = 0; j <= segments; j++) {
      const t = j / segments, width = halfWidth * (.015 + Math.pow(Math.sin(Math.PI * (.09 + .91 * t)), .78));
      axis.copy(start).addScaledVector(along, reach * t * (.56 + .44 * t));
      axis.y += rise * Math.sin(t * 1.7) - droop * t * t;
      axis.addScaledVector(side, Math.sin(t * 4.) * twist * reach * .12);
      for (let k = 0; k < columns; k++) {
        const u=k/(columns-1),f=u*2-1;
        const marginWave=columns>3?Math.sin(t*23.0+f*1.5+heading)*.17*t:0;
        point.copy(axis).addScaledVector(side, width * f * Math.cos(t * twist) * (1+.052*Math.sin(t*13.+f)));
        point.y += width * (f * Math.sin(t * twist * 1.8) + (1 - Math.abs(f)) ** 2 * .48 + Math.abs(f)*marginWave);
        this.vertex(point, color, (.77 + t * .24) * (Math.abs(f)<.01 ? 1.10 : .95 + .045 * f), u, t, 1);
      }
      if (j < 1) continue;
      for (let k = 0; k < columns-1; k++) {
        const a = first + (j - 1) * columns + k;
        this.face(a, a + 1, a + columns); this.face(a + 1, a + columns + 1, a + columns);
      }
    }
    return axis.clone();
  }
  spindle(a: T.Vector3, b: T.Vector3, radius: number, color: number, sides = 4) {
    this.stem([a, new T.Vector3().lerpVectors(a,b,.38), new T.Vector3().lerpVectors(a,b,.67), b],
      [.0004, radius, radius * .83, .00025], color, sides);
  }
  finish() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.texcoords, 2));
    geometry.setAttribute('bladeSurface',new T.Float32BufferAttribute(this.bladeSurface,1));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    return geometry;
  }
}

export interface PlantInstance { x: number; y: number; z: number; scale: number; yaw: number; tint?: number }

export function plantBatch(name: string, geometry: T.BufferGeometry, material: T.Material, placements: PlantInstance[], layer: string, region: string) {
  const mesh = new T.InstancedMesh(geometry, material, placements.length);
  mesh.name = name;
  Object.assign(mesh.userData, { layer, region, category: 'plant', kind: 'solid' });
  const transform = new T.Object3D(), tint = new T.Color();
  placements.forEach((plant, i) => {
    transform.position.set(plant.x, plant.y, plant.z); transform.rotation.y = plant.yaw;
    transform.scale.setScalar(plant.scale); transform.updateMatrix(); mesh.setMatrixAt(i, transform.matrix);
    if (plant.tint !== undefined) mesh.setColorAt(i, tint.setScalar(plant.tint));
  });
  mesh.computeBoundingSphere();
  if (mesh.boundingSphere) mesh.boundingSphere.radius += .55;
  mesh.receiveShadow = true;
  return mesh;
}
