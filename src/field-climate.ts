import * as T from 'three';
import { surfaceMoisture } from './ripple';

export type MaterialShader = Parameters<T.Material['onBeforeCompile']>[0];

export class FieldClimate {
  uniforms = {
    uGardenTime: { value: 0 },
    uGardenWind: { value: .58 },
    uGardenWet: { value: .83 },
    uGardenPlayer: { value: new T.Vector4(10000, 10000, 0, 0) },
    uGardenTrail: { value: new T.Vector4(10000, 10000, 0, 0) },
  };
  private lastTime: number | undefined;
  private stamp = new T.Vector2(10000, 10000);

  update(weather: string, time: number, player?: T.Vector3 | null) {
    const u = this.uniforms;
    const dt = this.lastTime === undefined ? 0 : Math.max(0, Math.min(time - this.lastTime, 3));
    this.lastTime = time;
    u.uGardenTime.value = time;
    const strength = weather === 'storm' ? 2.5 : weather === 'wind' ? 1.8 : weather === 'fog' ? .27 : weather === 'rain' ? .88 : .58;
    u.uGardenWind.value = T.MathUtils.damp(u.uGardenWind.value, strength, 1.6, dt);
    u.uGardenWet.value = surfaceMoisture(u.uGardenWet.value, weather, dt);
    const foot = u.uGardenPlayer.value, trail = u.uGardenTrail.value;
    trail.z *= Math.exp(-dt * 1.9);
    if (!player) {
      foot.z = 0;
      this.stamp.set(10000, 10000);
      return;
    }
    if (foot.z > 0 && Math.hypot(player.x - this.stamp.x, player.z - this.stamp.y) > .36) {
      trail.set(this.stamp.x, this.stamp.y, 1, 0);
      this.stamp.set(player.x, player.z);
    }
    if (foot.z === 0) this.stamp.set(player.x, player.z);
    foot.set(player.x, player.z, 1, 0);
  }
}

const motion = `
uniform float uGardenTime;
uniform float uGardenWind;
uniform vec4 uGardenPlayer;
uniform vec4 uGardenTrail;
vec3 gardenFoot(vec2 p, vec4 foot) {
  vec2 offset = p - foot.xy;
  float distanceToFoot = length(offset);
  float pressure = (1.0 - smoothstep(.09, .64, distanceToFoot)) * foot.z;
  return vec3(offset.x, 0., offset.y) * (pressure * .24 / max(.08, distanceToFoot)) - vec3(0., pressure * .16, 0.);
}
vec3 gardenBend(vec3 p, float stiffness, float underfoot) {
  vec2 wind = vec2(.89, .45);
  float gust = sin(dot(p.xz, vec2(.38, .19)) - uGardenTime * 1.22);
  float eddy = sin(dot(p.xz, vec2(1.52, -.72)) + uGardenTime * 1.75);
  float flutter = sin(p.x * 8.2 + p.z * 4.6 + uGardenTime * 4.3);
  vec2 breeze = wind * ((.045 + .060 * gust + .026 * eddy) * uGardenWind);
  breeze += vec2(-wind.y, wind.x) * (.012 * flutter * uGardenWind);
  vec3 bend = vec3(breeze.x, -.013 * abs(gust) * uGardenWind, breeze.y);
  bend += (gardenFoot(p.xz, uGardenPlayer) + gardenFoot(p.xz, uGardenTrail) * .63) * underfoot;
  return bend * stiffness;
}`;

/** Convert world-space wind back to each stem's local coordinates, including GLB quantization scales. */
export function plantMotion(shader: MaterialShader, climate: FieldClimate, kind: 'grass' | 'crop' | 'tree', instanced = false) {
  Object.assign(shader.uniforms, climate.uniforms);
  shader.vertexShader = motion + '\n' + shader.vertexShader;
  const basis = instanced ? 'modelMatrix * instanceMatrix' : 'modelMatrix';
  const height = instanced ? 'max(0., world.y - basis[3].y)' : kind === 'grass' ? 'max(0., world.y - .075)' : 'max(0., world.y - .45)';
  const stiffness = kind === 'grass' ? 'smoothstep(0., .26, height)' : kind === 'tree' ? 'min(height * height * .051, 1.7)' : 'min(height * height * .48 + height * .17, 2.55)';
  // The old lawn spans the new paddy. Submerge these particular crossed cards beneath its mud.
  const bed = kind === 'grass' && !instanced ? 'if (world.x > -9.62 && world.x < -3.53 && world.z > 10.49 && world.z < 13.37) shift.y -= .7;' : '';
  shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    mat4 basis = ${basis};
    vec3 world = (basis * vec4(transformed, 1.)).xyz;
    float height = ${height};
    vec3 shift = gardenBend(world, ${stiffness}, ${kind === 'grass' ? '1.' : '.12'});
    ${bed}
    transformed += transpose(mat3(basis)) * shift / max(vec3(.00001), vec3(dot(basis[0].xyz, basis[0].xyz), dot(basis[1].xyz, basis[1].xyz), dot(basis[2].xyz, basis[2].xyz)));
  `);
}

/** Soil darkens in the furrows. Water collects between raised board grain and plank joins first. */
export function weatheredSurface(shader: MaterialShader, climate: FieldClimate, family: 'soil' | 'wood' | 'turf') {
  Object.assign(shader.uniforms, climate.uniforms);
  shader.vertexShader = 'varying vec3 vYardWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvYardWorld = (modelMatrix * vec4(transformed, 1.)).xyz;');
  shader.fragmentShader = `
    uniform float uGardenWet;
    varying vec3 vYardWorld;
    float yardHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 4375.5453); }
    float yardNoise(vec2 p) {
      vec2 c = floor(p), s = fract(p); s = s * s * (3. - 2. * s);
      return mix(mix(yardHash(c), yardHash(c + vec2(1,0)), s.x), mix(yardHash(c + vec2(0,1)), yardHash(c + 1.), s.x), s.y);
    }\n` + shader.fragmentShader;
  const effect = family === 'wood' ? `
    vec2 wp = vYardWorld.xz;
    float board = floor(wp.x / .145);
    float joint = min(fract(wp.x / .145), 1. - fract(wp.x / .145)) * .145;
    float longJoint = abs(fract((wp.y + yardHash(vec2(board, 9.)) * 2.5) / 2.9) - .5) * 2.9;
    float joinWidth = max(fwidth(wp.x), .0015);
    float face = smoothstep(.0008, .003 + joinWidth, min(joint, longJoint));
    float pores = yardNoise(vec2(wp.x * 13., wp.y * 2.2));
    float wet = uGardenWet * smoothstep(.12, .78, pores + .21 * yardNoise(wp * .79));
    diffuseColor.rgb *= mix(.86, 1.07, yardHash(vec2(board, 13.))) * mix(.48, 1., face) * (1. - .34 * wet);
  ` : family === 'soil' ? `
    float pores = yardNoise(vYardWorld.xz * 2.9) * .6 + yardNoise(vYardWorld.xz * 17.) * .4;
    float wet = uGardenWet * smoothstep(.20, .83, pores);
    diffuseColor.rgb *= (1. - wet * .46) * mix(.87, 1.08, pores);
  ` : `
    float pores = yardNoise(vYardWorld.xz * .85);
    float wet = uGardenWet * pores;
    diffuseColor.rgb *= vec3(.86, .89, .70) * mix(.87, 1.06, pores);
  `;
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + effect)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(.30, roughnessFactor), ' + (family === 'wood' ? '.14' : family === 'soil' ? '.27' : '.52') + ', wet);');
}

export function waxyMaize(shader: MaterialShader) {
  shader.vertexShader = 'varying vec2 vLeafVeins; varying float vBlade; attribute float bladeSurface;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvLeafVeins = uv;vBlade=bladeSurface;');
  shader.fragmentShader = 'varying vec2 vLeafVeins; varying float vBlade; uniform float uGardenWet;\n' + shader.fragmentShader;
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float blade = abs(vLeafVeins.x - .5) * 2.;
    float rib = 1. - smoothstep(.009, .038 + fwidth(blade), blade);
    float veins = .5 + .5 * cos(blade * 189. + sin(vLeafVeins.y * 13.) * blade);
    float resolvable = 1. - smoothstep(.012, .07, fwidth(blade));
    float pigment=sin(vLeafVeins.x*32.+sin(vLeafVeins.y*17.)*.33)*sin(vLeafVeins.y*54.+blade*7.);
    vec2 dc=vLeafVeins*vec2(9.,64.),cell=floor(dc);vec2 local=fract(dc)-.5;
    float chance=fract(sin(dot(cell,vec2(19.33,41.37)))*7531.2);
    local-=vec2(chance-.5,fract(chance*39.2)-.5)*.59;
    float dewRadius=.075+chance*.087;
    float bead=(1.-smoothstep(dewRadius*.65,dewRadius+min(.1,fwidth(local.x)),length(local)))*step(.73,chance)*resolvable*vBlade*uGardenWet;
    float highlight=(1.-smoothstep(.012,.069,distance(local,vec2(-.038,.043))))*bead;
    float stalkFiber=sin(vLeafVeins.x*113.1+sin(vLeafVeins.y*16.)*.8)*.033+sin(vLeafVeins.x*68.)*.027;
    diffuseColor.rgb*=1.+(1.-vBlade)*stalkFiber*resolvable;
    diffuseColor.rgb *= mix(vec3(1.),vec3(.94, 1.01, .87) * (.91 + .12 * veins * resolvable + pigment*.047*resolvable),vBlade);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.30 + vec3(.024,.021,.006), rib * resolvable*vBlade);
    diffuseColor.rgb*=1.-bead*.14;
  `).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - .13 * uGardenWet * vBlade, .36, .82);')
    .replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*vBlade*(.07 + .12*(1.-abs(dot(normal,normalize(vViewPosition)))))+vec3(.67,.74,.65)*highlight;\n#include <opaque_fragment>');
}
