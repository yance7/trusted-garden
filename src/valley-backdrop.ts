import * as T from 'three';
import type { AppState } from './state';

// The source covers elevations −9° to +32.4°. A stable azimuth keeps the pass
// west of the boardwalk while sun, clouds and the player move independently.
const valleyShader = `
  uniform sampler2D valleyMap;
  uniform float valleyReady;
  uniform vec3 valleyClimate;
  uniform vec3 valleyAir;
  uniform float valleyMist;
  vec3 drawValley(vec3 skyColor, vec3 ray, vec3 sunDirection, vec3 dx, vec3 dy) {
    float lowAir = 1. - smoothstep(.015, .46, max(0.,ray.y));
    skyColor = mix(skyColor, valleyAir, lowAir * valleyMist);
    if (valleyReady < .5 || ray.y > .42) return skyColor;
    float elevation = asin(clamp(ray.y, -.99, .99));
    float u = atan(ray.z, ray.x) * .159154943 + .695;
    float v = (elevation / .72 + .15707963) / .72256631;
    if (v > 1.0) return skyColor;
    // Unwrapped derivatives avoid a vertical mip seam at the atan discontinuity.
    vec2 gradient = vec2(-ray.z, ray.x) * (.159154943 / max(.001, dot(ray.xz, ray.xz)));
    float latitudeScale = 1.0 / (.72 * .72256631 * max(.05, length(ray.xz)));
    vec4 ridge = textureGrad(valleyMap, vec2(u, max(v, .001)),
      vec2(dot(gradient, dx.xz), dx.y * latitudeScale), vec2(dot(gradient, dy.xz), dy.y * latitudeScale));
    if (ridge.a < .002) return skyColor;
    float visibility = valleyClimate.x, dusk = valleyClimate.y, cloud = valleyClimate.z;
    float backlight = smoothstep(-.35, 1., dot(normalize(ray.xz), normalize(sunDirection.xz)));
    float foot = 1. - smoothstep(.015, .26, elevation);
    float luma = dot(ridge.rgb, vec3(.2126,.7152,.0722));
    vec3 stone = mix(vec3(luma), ridge.rgb, .74 - cloud*.18);
    vec3 blueShade = mix(vec3(.88, 1.00, 1.11), vec3(.64,.74,.94), dusk);
    stone *= blueShade * mix(1.07, .57, dusk) * (1.01 - .18*backlight);
    vec3 air = mix(valleyAir, min(skyColor, vec3(1.12)), .22 + backlight*.12);
    air = mix(air, vec3(.52,.33,.24), dusk * (.37 + .20*backlight) * (1.-cloud));
    float haze = clamp(.10 + .13*foot + .10*backlight + (1.-visibility)*.58, .0, .95);
    vec3 distant = mix(stone, air * (1.0 - .32*dusk), haze);
    return mix(skyColor, distant, ridge.a * visibility);
  }
`;

export class ValleyBackdrop {
  private texture = { value: null as T.Texture | null };
  private ready = { value: 0 };
  private climate = { value: new T.Vector3(1, 0, .23) };
  private air = { value: new T.Color() };
  private mist = { value: 0 };
  private detailRequested = false;
  private level = 0;
  private disposed = false;

  constructor(material: T.ShaderMaterial, private maxTextureSize: number) {
    Object.assign(material.uniforms, { valleyMap: this.texture, valleyReady: this.ready, valleyClimate: this.climate, valleyAir: this.air, valleyMist: this.mist });
    const output = '#include <tonemapping_fragment>';
    material.fragmentShader = valleyShader + material.fragmentShader.replace(output,
      'gl_FragColor.rgb = drawValley(gl_FragColor.rgb, direction, vSunDirection, dFdx(direction), dFdy(direction));\n' + output);
    this.load('valley-preview', 1);
  }

  private load(name: string, level: number) {
    new T.TextureLoader().load(new URL(`field-guide/${name}.webp`, document.baseURI).href, map => {
      if (this.disposed || level < this.level) { map.dispose(); return; }
      map.colorSpace = T.SRGBColorSpace;
      map.wrapS = T.RepeatWrapping;
      this.texture.value?.dispose();
      this.texture.value = map;
      this.level = level;
      this.ready.value = 1;
    }, undefined, () => { /* Keep the current level; geometry and the sky are self-contained. */ });
  }

  upgrade(quality: AppState['quality']) {
    if (this.detailRequested || this.disposed || this.maxTextureSize < 8192 || quality === 'performance') return;
    if (quality === 'auto' && matchMedia('(pointer: coarse)').matches) return;
    this.detailRequested = true;
    this.load('valley-ridgeline', 2);
  }

  setWeather(weather: AppState['weather'], dusk: number, cloud: number, fog: T.Color) {
    const visibility = weather === 'fog' ? .035 : weather === 'storm' ? .22 : weather === 'rain' ? .49 : weather === 'heat' ? .76 : .98;
    this.climate.value.set(visibility, dusk, cloud);
    this.mist.value = weather === 'fog' ? .98 : weather === 'storm' ? .81 : weather === 'rain' ? .64 : cloud * .20;
    this.air.value.copy(fog);
  }

  dispose() { this.disposed = true; this.texture.value?.dispose(); }
}
