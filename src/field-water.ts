import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { FieldClimate } from './field-climate';
import { pond, rippleFor, type FarmWaterControls, type FishPose } from './ripple';
import { feedImpact } from './feeding';

export const waterReflectionLayer = 11;
type Basin = 'pond' | 'rice' | 'aqua';

const waveFunctions = `
uniform float uGardenTime;
uniform float uGardenWind;
uniform float uRainRate;
uniform float uWaterPump;
uniform vec4 uBounds;
uniform vec3 uFishA;
uniform vec3 uFishB;
uniform vec3 uFeedA;
uniform vec3 uFeedB;
float waterEdge(vec2 p) {
  vec2 q = abs(p - uBounds.xy);
  #ifdef FIELD_POND
    return smoothstep(.005, .38, uBounds.z - length(q));
  #else
    return smoothstep(.002, .19, min(uBounds.z - q.x, uBounds.w - q.y));
  #endif
}
float waterHash(vec2 p) {
  vec3 h = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); h += dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
// Each event has a finite crest, lifetime and radius of influence.
vec2 fishRing(vec2 p, vec3 fish, float phase) {
  vec2 d = p - fish.xy; float r = length(d);
  float age = fract(uGardenTime * .89 + phase);
  float delta = r - age * .78;
  float crest = cos(delta * 37.) * exp(-delta * delta * 97.);
  return d / max(.015,r) * (crest * fish.z * (1. - age) * .10);
}
vec2 droplet(vec2 cellUV, float t) {
  vec2 cell = floor(cellUV);
  float seed = waterHash(cell);
  vec2 d = fract(cellUV) - (.20 + .60 * vec2(seed, waterHash(cell + 19.4)));
  float age = fract(t + seed * 5.);
  float rad = length(d), offset = rad - age * .34;
  return d / max(rad,.04) * (cos(offset * 71.) * exp(-offset * offset * 340.) * (1. - age) * .075);
}
vec2 pelletRing(vec2 p, vec3 hit) {
  if(hit.z<0.)return vec2(0.);
  vec2 d=p-hit.xy;float r=length(d),offset=r-.48*hit.z;
  return d/max(.018,r)*cos(offset*66.)*exp(-offset*offset*340.)*(1.-hit.z/1.1)*.089;
}
float surfaceHeight(vec2 p) {
  float t = uGardenTime;
  float v = sin(dot(p,vec2(3.1,1.65))-t*1.55) * .010 + sin(dot(p,vec2(-1.35,4.6))-t*1.17) * .005;
  return v * (.38 + uGardenWind) * WATER_SWELL * waterEdge(p);
}
vec2 waterSlope(vec2 p) {
  float t = uGardenTime;
  vec2 slope = cos(dot(p,vec2(3.1,1.65))-t*1.55) * vec2(.032,.017)
             + cos(dot(p,vec2(-1.35,4.6))-t*1.17) * vec2(-.0067,.023);
  slope += cos(dot(p,vec2(11.8,3.14))-t*2.74) * vec2(.020,.006);
  slope += sin(dot(p,vec2(7.2,-12.6))+t*2.05+sin(p.x*2.1-t*.38)) * vec2(.011,-.018);
  slope *= (.58 + uGardenWind) * WATER_SWELL;
  #ifdef FIELD_POND
    slope += fishRing(p,uFishA,.13) + fishRing(p,uFishB,.63);
    slope += pelletRing(p,uFeedA) + pelletRing(p,uFeedB);
    vec2 outlet = p - (uBounds.xy + vec2(.76,.47));
    float r = length(outlet);
    slope += (outlet/max(.018,r)) * cos(r*31.-t*10.) * exp(-r*2.05) * uWaterPump * .17;
  #else
    vec2 outlet = p - (uBounds.xy + vec2(-uBounds.z+.18, uBounds.w*.57));
    float r = length(outlet);
    slope += outlet / max(r,.012) * cos(r*26.-t*7.) * exp(-r*3.2) * uWaterPump * .095;
  #endif
  #ifndef FIELD_AQUA
    if (uRainRate > .01) slope += uRainRate * (droplet(p*2.65,t*1.14) + droplet(p*3.13+21.,t*1.36));
  #endif
  return slope * waterEdge(p);
}`;

export function makeWater(basin: Basin, x: number, z: number, width: number, depth: number, level: number, normal: T.Texture | null, climate: FieldClimate, index = 0) {
  let geometry: T.BufferGeometry;
  if (basin === 'pond') {
    const coords: number[] = [], uv: number[] = [], indices: number[] = [];
    const rings = 24, sectors = 72;
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= sectors; j++) {
      const az = j / sectors * Math.PI * 2, px = Math.cos(az) * width * i / rings, pz = Math.sin(az) * width * i / rings;
      coords.push(px,0,pz); uv.push(px * .27,pz * .27);
      if (i < rings && j < sectors) { const a = i * (sectors + 1) + j, b = a + sectors + 1; indices.push(a,a + 1,b, a + 1,b + 1,b); }
    }
    geometry = new T.BufferGeometry(); geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3)); geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2)); geometry.setIndex(indices); geometry.computeVertexNormals();
  } else {
    geometry = new T.PlaneGeometry(width * 2, depth * 2, basin === 'rice' ? 32 : 12, basin === 'rice' ? 15 : 4);
    geometry.rotateX(-Math.PI / 2);
  }
  const material = new T.MeshPhysicalMaterial({
    color: basin === 'pond' ? 0x2b514a : basin === 'rice' ? 0x737d5b : 0x628c85,
    roughness: basin==='pond'?.245:.20, metalness: .025, specularIntensity: .91, ior: 1.333,
    normalMap: normal, normalScale: new T.Vector2(.16,.16), envMapIntensity: 1.25,
    transparent: true, opacity: 1, side: T.FrontSide, depthWrite: false
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = {pond: 'Fish pond · rain, wind, fish wakes and diffuser', rice: 'Flooded rice · shallow standing water', aqua: 'Aquaponics · circulating channel'}[basin] + (basin === 'aqua' ? ' ' + (index + 1) : '');
  mesh.position.set(x, level, z); mesh.receiveShadow = true; mesh.renderOrder = 3;
  Object.assign(mesh.userData,{layer:'water',region:basin,kind:'water',category:'water'});
  const ripple = rippleFor(basin);
  const uniforms = {
    ...climate.uniforms, uBounds: {value: new T.Vector4(x,z,width,depth)}, uRainRate: {value:0}, uWaterPump: {value:0},
    uFishA: {value: new T.Vector3()}, uFishB: {value: new T.Vector3()}, uRippleOffset: {value: new T.Vector2()},
    uFeedA:{value:new T.Vector3(0,0,-1)},uFeedB:{value:new T.Vector3(0,0,-1)},
    uWaterMirror: {value: null as T.Texture | null}, uMirrorProject: {value:new T.Matrix4()}, uMirrorAmount: {value:0},
  };
  const defines = '#define FIELD_' + basin.toUpperCase() + '\n#define WATER_SWELL ' + (basin === 'pond' ? '1.0' : basin === 'rice' ? '.37' : '.15') + '\n';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    const prefix = defines + waveFunctions + '\nvarying vec3 vWaterPosition;\n';
    shader.vertexShader = prefix + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vWaterPosition = (modelMatrix * vec4(transformed,1.)).xyz;
      transformed.y += surfaceHeight(vWaterPosition.xz);
      vWaterPosition.y += surfaceHeight(vWaterPosition.xz);
    `);
    shader.fragmentShader = prefix + `uniform vec2 uRippleOffset;
      uniform sampler2D uWaterMirror; uniform mat4 uMirrorProject; uniform float uMirrorAmount;
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec2 slope = waterSlope(vWaterPosition.xz);
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec2 n1 = texture2D(normalMap,vWaterPosition.xz*.26 + uRippleOffset).rg * 2. - 1.;
        vec2 n2 = texture2D(normalMap,vWaterPosition.zx*.59 - uRippleOffset*.71).gr * 2. - 1.;
        slope += (n1 * .064 + n2 * .038) * WATER_SWELL * waterEdge(vWaterPosition.xz);
      #endif
      vec3 waterNormal = normalize(vec3(-slope.x, 1., -slope.y));
      normal = normalize(mat3(viewMatrix) * waterNormal);
    `).replace('#include <opaque_fragment>', `
      vec3 incident = normalize(cameraPosition - vWaterPosition);
      float grazing = pow(1. - max(.0,dot(waterNormal,incident)), 4.);
      float fresnel = .025 + .94 * grazing;
      if (uMirrorAmount > .001) {
        vec4 projected = uMirrorProject * vec4(vWaterPosition, 1.);
        vec2 reflectionUv = projected.xy / max(.001,projected.w);
        reflectionUv = clamp(reflectionUv + slope * .053, vec2(.006),vec2(.994));
        vec2 smear = vec2(.0025 + .0015 * uGardenWind, .0017);
        vec3 reflection = texture2D(uWaterMirror,reflectionUv).rgb * .4;
        reflection += (texture2D(uWaterMirror,reflectionUv+smear).rgb+texture2D(uWaterMirror,reflectionUv-smear).rgb)*.22;
        reflection += texture2D(uWaterMirror,reflectionUv+vec2(smear.x,-smear.y)).rgb*.16;
        reflection = reflection / (vec3(1.) + reflection*.43);
        outgoingLight = mix(outgoingLight, reflection, (.10 + fresnel * .82) * uMirrorAmount);
      }
      #ifdef FIELD_POND
        float under = mix(.29, .49, waterEdge(vWaterPosition.xz));
        vec2 diffuser = vWaterPosition.xz - (uBounds.xy + vec2(.76,.47));
        float boil = exp(-dot(diffuser,diffuser)*14.) * uWaterPump;
        outgoingLight += vec3(.060,.084,.076) * boil * (.6 + .4*cos(length(diffuser)*45.-uGardenTime*9.));
      #elif defined(FIELD_RICE)
        float under = .31;
      #else
        float under = .25;
      #endif
      diffuseColor.a = mix(under, .96, fresnel);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => 'bounded-field-water-' + basin;
  let mirror: Reflector | undefined, useMirror = false, interval = .20, lastRender = -100;
  const mirrorInverse = new T.Matrix4(), cameraMatrix = new T.Matrix4();
  let dirtyLighting = true, lastLight = '';
  if (basin !== 'aqua') {
    mirror = new Reflector(new T.BufferGeometry(), { textureWidth: basin === 'pond' ? 544 : 320, textureHeight: basin === 'pond' ? 384 : 224, multisample: 0, clipBias:.002 });
    mirror.position.copy(mesh.position); mirror.rotation.x = -Math.PI / 2; mirror.updateMatrixWorld();
    mirrorInverse.copy(mirror.matrixWorld).invert(); uniforms.uWaterMirror.value = mirror.getRenderTarget().texture;
    mesh.onBeforeRender = (renderer,scene,camera) => {
      if (!useMirror || !mirror || scene.overrideMaterial || camera.position.y < level || !(camera instanceof T.PerspectiveCamera)) return;
      const nearEnough = camera.position.distanceToSquared(mesh.position) < (basin === 'pond' ? 27 * 27 : 14 * 14);
      if (!nearEnough) { uniforms.uMirrorAmount.value = 0; return; }
      const t = climate.uniforms.uGardenTime.value;
      if (t - lastRender < interval || (!dirtyLighting && cameraMatrix.equals(camera.matrixWorld) && t - lastRender < 2.5)) return;
      lastRender = t; dirtyLighting = false; cameraMatrix.copy(camera.matrixWorld);
      mirror.getReflectionCamera(camera).layers.set(waterReflectionLayer);
      mirror.onBeforeRender(renderer,scene,camera,mirror.geometry,mirror.material as T.Material,null as unknown as T.Group);
      const projector = (mirror.material as T.ShaderMaterial).uniforms.textureMatrix.value as T.Matrix4;
      uniforms.uMirrorProject.value.multiplyMatrices(projector, mirrorInverse);
      uniforms.uMirrorAmount.value = 1;
    };
  }
  return {
    mesh, offset: uniforms.uRippleOffset.value,
    update(time: number, weather: string, sunTime: number, controls: FarmWaterControls, a: FishPose, b: FishPose, lite: boolean, feedAge = -1) {
      uniforms.uRippleOffset.value.set(ripple.phase[0] + index * .16 + time * ripple.speed[0], ripple.phase[1] + index * .12 + time * ripple.speed[1]);
      uniforms.uRainRate.value = weather === 'storm' ? 1.5 : weather === 'rain' ? .95 : 0;
      uniforms.uWaterPump.value = basin === 'pond' ? Number(controls.aerating) : basin === 'rice' ? Number(controls.irrigating) : Number(controls.circulating);
      uniforms.uFishA.value.set(a.x,a.z,a.wake); uniforms.uFishB.value.set(b.x,b.z,b.wake);
      if(basin==='pond'){feedImpact(feedAge,0,uniforms.uFeedA.value);feedImpact(feedAge,3,uniforms.uFeedB.value);}
      useMirror = !lite; interval = basin === 'pond' ? .14 : .28;
      if (!useMirror) uniforms.uMirrorAmount.value = 0;
      const light = weather + Math.round(sunTime * 32);
      if (light !== lastLight) { dirtyLighting = true; lastLight = light; }
    },
    dispose() { mirror?.geometry.dispose(); mirror?.dispose(); }
  };
}

/** Rebuild the original solid cylinder as a hollow concrete tank with a submerged floor and a rolled coping. */
export function openPondTank(mesh: T.Mesh) {
  const profile = [[3.28,.09],[3.34,.11],[3.35,1.27],[3.335,1.325],[3.30,1.352],[3.08,1.352],[3.041,1.326],[3.031,.42],[2.91,.31],[.001,.30]];
  const ring = new T.LatheGeometry(profile.map(([r,y]) => new T.Vector2(r,y)),96);
  const uv = ring.attributes.uv, distance=[0];
  for(let j=1;j<profile.length;j++)distance.push(distance[j-1]+Math.hypot(profile[j][0]-profile[j-1][0],profile[j][1]-profile[j-1][1]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i,uv.getX(i)*12,distance[i%profile.length]*.75);
  mesh.geometry.dispose(); mesh.geometry = ring; mesh.position.set(pond.x,0,pond.z); mesh.scale.setScalar(1);
}
