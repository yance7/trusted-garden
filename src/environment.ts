import * as T from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import type { AppState } from './state';
import { renderPixelRatio } from './render-budget';
import { outdoorRadiance, ruralHorizon } from './rural-horizon';
import { canopyLayer } from './windbreak';
import { ValleyBackdrop } from './valley-backdrop';
import { fieldRandom } from './field-geometry';
import { waterReflectionLayer } from './field-water';
import { lampAt } from './ripple';

class FarmAmbientOcclusion extends GTAOPass {
  override render(...args: Parameters<GTAOPass['render']>) {
    // The generic normals pass treats every cutout leaf portrait as a solid rectangle.
    // These distant crowns carry baked branch occlusion and stay in the beauty and reflection passes.
    const mask = this.camera.layers.mask;
    this.camera.layers.disable(canopyLayer);
    try { super.render(...args); } finally { this.camera.layers.mask = mask; }
  }
}

export class Environment {
  renderer: T.WebGLRenderer; scene: T.Scene; camera: T.PerspectiveCamera;
  sun = new T.DirectionalLight(0xfff3db, 3.5); hemi = new T.HemisphereLight(0xc6dcf6, 0x696d4b, 1.6); sky = new Sky();
  composer: EffectComposer; ao: GTAOPass; pmrem: T.PMREMGenerator; env: T.WebGLRenderTarget; rain: T.LineSegments;
  private rainTime = {value: 0}; private rainWind = {value: .22}; private envKey = '';
  private sunrise: T.Texture | null = null;
  private valley: ValleyBackdrop;
  private countryside: ReturnType<typeof ruralHorizon>;
  private entered = false;
  quality = ''; signature = ''; width = 0; height = 0; dynamicScale = 1; autoLite = false;
  sunDir = new T.Vector3(.4, .8, .3); shadowFocus: T.Vector3 | null = null;
  // Authored site footprint plus the tallest caster, used to re-fit the shadow box each time the sun moves.
  static readonly site = { x: 22.5, z: 17.5, h: 5 }; shadowFit = { left: -24, right: 24, top: 19, bottom: -19 };
  constructor(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    camera.layers.enable(canopyLayer);
    scene.add(this.sun, this.sun.target, this.hemi); this.sun.castShadow = true;
    // Frustum fitted to the 38x31 m site: shadow texels stay near 1 cm, which is what
    // stops the large flat equipment panels from self-shadowing into speckle.
    Object.assign(this.sun.shadow.camera, { left: -24, right: 24, top: 19, bottom: -19, near: .5, far: 130 });
    this.sun.shadow.bias = -.00004; this.sun.shadow.normalBias = .075; this.sun.shadow.mapSize.set(3072, 3072);
    this.sky.scale.setScalar(520); scene.add(this.sky);
    this.sky.layers.enable(waterReflectionLayer); this.hemi.layers.enable(waterReflectionLayer); this.sun.layers.enable(waterReflectionLayer);
    const sky = this.sky.material.uniforms;
    sky.turbidity.value=3.25; sky.rayleigh.value=1.7; sky.mieCoefficient.value=.0045; sky.mieDirectionalG.value=.83;
    sky.cloudScale.value=.00135; sky.cloudSpeed.value=.000010; sky.cloudElevation.value=.33;
    sky.fieldPanorama={value:null}; sky.photoSkyMix={value:0};
    this.sky.material.fragmentShader='uniform sampler2D fieldPanorama; uniform float photoSkyMix;\n'+this.sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );',`
      if (photoSkyMix > .001) {
        // Match the measured sun in the panorama. The elevation warp fixes both the horizon and zenith.
        float rayAz=atan(direction.z,direction.x),sunAz=atan(vSunDirection.z,vSunDirection.x);
        float el=asin(clamp(direction.y,-.99999,.99999));
        float sourceEl=atan(tan(el)*(.14223/max(.065,tan(asin(clamp(vSunDirection.y,-.95,.95))))));
        vec2 uvPhoto=vec2(fract(.59912+(rayAz-sunAz)*.159154943),.5+sourceEl*.318309886);
        vec3 plate=texture2D(fieldPanorama,uvPhoto).rgb;
        // The skyline belongs to this farm. Retain far-field photographic airlight and the original solar disc.
        float da=atan(sin(rayAz-sunAz),cos(rayAz-sunAz));
        float disk=(1.-smoothstep(.037,.098,length(vec2(da,(sourceEl-.141)*1.28))))*smoothstep(.62,.93,dot(plate,vec3(.24,.66,.10)));
        float altitude=smoothstep(.345,.42,sourceEl);
        vec3 airlight=texture2D(fieldPanorama,vec2(uvPhoto.x,.71)).rgb;
        vec3 haze=mix(vec3(.58,.71,.78),vec3(.91,.83,.67),pow(.5+.5*cos(da),2.));
        airlight=mix(haze,airlight,.28+smoothstep(0.,.39,sourceEl)*.49);
        plate=mix(airlight,plate,max(disk,altitude));
        vec3 radiance=plate*.77/(vec3(1.)-plate*.62);
        texColor=mix(texColor,radiance,photoSkyMix);
      }
      gl_FragColor=vec4(texColor,1.);
    `);
    this.valley = new ValleyBackdrop(this.sky.material, renderer.capabilities.maxTextureSize);
    new T.TextureLoader().load(new URL('field-guide/sky-sunrise.webp',document.baseURI).href,texture=>{
      texture.colorSpace=T.SRGBColorSpace;texture.wrapS=T.RepeatWrapping;texture.mapping=T.EquirectangularReflectionMapping;
      this.sunrise=texture;sky.fieldPanorama.value=texture;this.signature='';
    },undefined,()=>{});
    this.sunDir.set(-.49,.72,.50).normalize(); sky.sunPosition.value.copy(this.sunDir);
    this.pmrem = new T.PMREMGenerator(renderer);
    const probe=outdoorRadiance(this.sunDir,.23,0);
    this.env=this.pmrem.fromEquirectangular(probe);probe.dispose();scene.environment=this.env.texture;scene.environmentIntensity=.80;
    this.countryside=ruralHorizon();scene.add(this.countryside.group);scene.fog = new T.FogExp2(0xbdcbd0, .0057);
    const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType }); target.samples = Math.min(4, renderer.capabilities.maxSamples);
    this.composer = new EffectComposer(renderer, target); this.composer.addPass(new RenderPass(scene, camera));
    // GTAO reuses the beauty buffer, so ambient occlusion costs one extra geometry pass instead of two.
    this.ao = new FarmAmbientOcclusion(scene, camera, 1, 1); this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.updateGtaoMaterial({ radius: .3, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 6, distanceFallOff: 1, screenSpaceRadius: false });
    this.ao.blendIntensity = .55; this.composer.addPass(this.ao);
    this.composer.addPass(new OutputPass());
    const drops = [], tips=[], r=fieldRandom(32618);
    for (let i=0;i<1400;i++) {
      const x=(r()-.5)*53,y=r()*20,z=(r()-.5)*45;
      drops.push(x,y,z,x,y,z);tips.push(0,.10+r()*.12);
    }
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(drops,3));geometry.setAttribute('streak',new T.Float32BufferAttribute(tips,1));
    const rainMaterial=new T.LineBasicMaterial({color:0xcedfe3,transparent:true,opacity:.34,depthWrite:false});
    rainMaterial.onBeforeCompile=shader=>{
      shader.uniforms.uFall=this.rainTime;shader.uniforms.uSlant=this.rainWind;
      shader.vertexShader='attribute float streak; uniform float uFall; uniform float uSlant;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float y=mod(position.y-uFall,20.);
        transformed=vec3(mod(position.x+26.5+(20.-y)*uSlant,53.)-26.5,y,position.z);
        transformed+=vec3(-uSlant,1.,-.045)*streak;
        if ((transformed.x>4.74 && transformed.x<15.26 && transformed.z> -10.4 && transformed.z< -3.4 && transformed.y<4.64-.255*abs(transformed.z+6.9))
          || (transformed.x>-.5 && transformed.x<6.5 && transformed.z> -13.25 && transformed.z< -8.55 && transformed.y<3.25)) transformed.y-=25.;
      `);
    };
    this.rain=new T.LineSegments(geometry,rainMaterial);this.rain.frustumCulled=false;this.rain.visible=false;scene.add(this.rain);
  }
  get renderScale() { return this.dynamicScale; }
  enter(quality: AppState['quality']) { this.entered = true; this.valley.upgrade(quality); }
  dispose() { this.valley.dispose(); }
  setQuality(state: AppState) {
    if (this.quality === state.quality) return;
    if (this.entered) this.valley.upgrade(state.quality);
    this.quality = state.quality; if (state.quality !== 'auto') this.dynamicScale = 1;
    this.autoLite = state.quality === 'auto' && this.dynamicScale <= .68;
    this.applyQuality();
  }
  /** Auto tier: resolution falls first, then AO and shadow resolution, never geometry or materials. */
  setAutoScale(scale: number) {
    if (Math.abs(scale - this.dynamicScale) < .001) return;
    this.dynamicScale = scale;
    const lite = this.quality === 'auto' && scale <= .68;
    if (lite !== this.autoLite) { this.autoLite = lite; this.applyQuality(); return; }
    this.width = 0;
  }
  private applyQuality() {
    const perf = this.quality === 'performance';
    this.ao.enabled = !perf && !this.autoLite;
    const size = perf ? 1024 : this.autoLite ? 2048 : 3072;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.needsUpdate = true; this.width = 0;
  }
  /** Walking re-renders shadows into a tight frustum around the researcher instead of the whole farm. */
  setShadowFocus(position: T.Vector3 | null) {
    const cam = this.sun.shadow.camera as T.OrthographicCamera;
    if (!position) {
      if (!this.shadowFocus) return;
      this.shadowFocus = null;
      this.sun.target.position.set(0, 0, 0); this.sun.position.copy(this.sunDir).multiplyScalar(65);
      this.fitShadowFrustum(); this.renderer.shadowMap.needsUpdate = true; return;
    }
    if (!this.shadowFocus) { this.shadowFocus = new T.Vector3(); cam.left = -9; cam.right = 9; cam.top = 9; cam.bottom = -9; cam.updateProjectionMatrix(); }
    this.shadowFocus.copy(position);
    this.sun.target.position.copy(position); this.sun.position.copy(position).addScaledVector(this.sunDir, 65);
  }
  /** The ortho box lives in light space, so a box sized to the site footprint drops the edge
   *  trees and cuts long shadows once the sun swings; re-project the site corners instead. */
  fitShadowFrustum() {
    const dir = this.sunDir.clone().normalize();
    const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0); else right.normalize();
    const up = new T.Vector3().crossVectors(dir, right).normalize();
    const probe = new T.Vector3(), { x, z, h } = Environment.site;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const px of [-x, x]) for (const pz of [-z, z]) for (const py of [0, h]) {
      probe.set(px - this.sun.target.position.x, py - this.sun.target.position.y, pz - this.sun.target.position.z);
      const lx = right.dot(probe), ly = up.dot(probe);
      minX = Math.min(minX, lx); maxX = Math.max(maxX, lx); minY = Math.min(minY, ly); maxY = Math.max(maxY, ly);
    }
    const fit = { left: minX - 1.5, right: maxX + 1.5, top: maxY + 1.5, bottom: minY - 1.5 };
    const changed = Math.abs(fit.left - this.shadowFit.left) > .01 || Math.abs(fit.right - this.shadowFit.right) > .01
      || Math.abs(fit.top - this.shadowFit.top) > .01 || Math.abs(fit.bottom - this.shadowFit.bottom) > .01;
    this.shadowFit = fit;
    if (!this.shadowFocus) {
      const cam = this.sun.shadow.camera as T.OrthographicCamera;
      Object.assign(cam, fit);
      if (changed) { cam.updateProjectionMatrix(); this.renderer.shadowMap.needsUpdate = true; }
    }
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    const hardwareLimit=Math.min(this.renderer.capabilities.maxTextureSize,this.renderer.getContext().getParameter(this.renderer.getContext().MAX_RENDERBUFFER_SIZE));
    const dpr = renderPixelRatio({ width: w, height: h, quality: this.quality, devicePixelRatio, hardwareLimit, scale: this.dynamicScale });
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
    // Ambient occlusion only modulates the beauty buffer, so half-resolution AO is invisible at a fraction of the cost.
    this.ao.setSize(Math.max(2, Math.round(w * dpr * .4)), Math.max(2, Math.round(h * dpr * .4)));
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  update(state: AppState, dt: number) {
    this.setQuality(state); this.resize();
    const signature = `${state.weather}-${state.time.toFixed(3)}`;
    if (this.signature !== signature) {
      this.renderer.shadowMap.needsUpdate = true;
      this.signature = signature;
      const cloud = state.weather==='storm'?.98:state.weather==='rain'?.86:state.weather==='fog'?.77:['cloud','overcast'].includes(state.weather)?.58:state.weather==='heat'?.10:.23;
      const dusk=lampAt(state.time),elevation = Math.pow(Math.max(0,Math.sin(Math.PI * state.time)),1.45) * .94 + .004 - .030 * state.time;
      const azimuth = -2.52 + 3.75 * state.time, sun = new T.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
      this.sunDir.copy(sun);
      if (this.shadowFocus) { this.sun.target.position.copy(this.shadowFocus); this.sun.position.copy(this.shadowFocus).addScaledVector(sun, 65); }
      else { this.sun.position.copy(sun).multiplyScalar(65); this.sun.target.position.set(0, 0, 0); }
      this.fitShadowFrustum();
      const sky=this.sky.material.uniforms;
      const morning = (1.-T.MathUtils.smoothstep(state.time,.25,.40))*T.MathUtils.smoothstep(state.time,.005,.055);
      const photograph=this.sunrise ? morning * (state.weather==='clear'?1:state.weather==='wind'?.83:state.weather==='heat'?.52:0) : 0;
      sky.photoSkyMix.value=photograph;sky.showSunDisc.value=1.-photograph;
      sky.sunPosition.value.copy(sun);sky.turbidity.value=2.2+cloud*3.3+(state.weather==='heat'?1.5:0);
      sky.cloudCoverage.value=.38+cloud*.51;sky.cloudDensity.value=.54+cloud*.4;
      sky.rayleigh.value=1.55+.27*(1-cloud);sky.mieCoefficient.value=.0038+cloud*.003;
      this.sun.intensity=(3.63-cloud*3.12)*(1.-dusk*.91);
      this.sun.color.setHex(0xffe8c6).lerp(new T.Color(0xffaa71),dusk).lerp(new T.Color(0xe0e8ed),cloud*.65);
      this.hemi.color.setHex(0xc2d9eb).lerp(new T.Color(0x8195b6),dusk);
      this.hemi.groundColor.setHex(0x7a7653).lerp(new T.Color(0x58594f),cloud);
      this.hemi.intensity=(1.06+cloud*.21)*(1.-dusk*.54)*(state.weather==='storm'?.66:1);
      const fog=this.scene.fog as T.FogExp2;
      fog.color.setHex(0xc4d3d7).lerp(new T.Color(0x98a8aa),cloud).lerp(new T.Color(0xbd9889),dusk*.55*(1.-cloud)).lerp(new T.Color(0xd6d2b9),photograph*.71);
      // Distant vegetation converges to the same air seen against the valley.
      // Daytime fog colour at sunset makes the far side of the field appear self-lit.
      fog.color.lerp(new T.Color(0x566374),dusk*(.83-.17*cloud));
      fog.density=state.weather==='fog'?.034:state.weather==='storm'?.019:state.weather==='rain'?.0125:.0057;
      if(cloud<.78)fog.density*=1.-dusk*.28;
      this.valley.setWeather(state.weather, dusk, cloud, fog.color);
      this.countryside.setLight(sun,cloud,dusk);
      this.scene.environmentIntensity=(.87+cloud*.12)*(1.-dusk*.52);
      const usePhotoProbe=!!this.sunrise&&photograph>.64;
      const envKey = usePhotoProbe?'photographic morning':(cloud>.78?'overcast':cloud>.42?'broken':'open') + (dusk>.62?'twilight':elevation<.42?'low':'day') + (state.time>.5?'pm':'am');
      this.scene.environmentRotation.y=usePhotoProbe?Math.atan2(sun.z,sun.x)-.6228:0;
      if (envKey!==this.envKey) {
        if (this.envKey || usePhotoProbe) {
          // Downsample outdoor lighting separately from the 4K visible sky.
          let raw:T.Texture;
          if (usePhotoProbe && this.sunrise) {
            const c=document.createElement('canvas');c.width=512;c.height=256;c.getContext('2d')!.drawImage(this.sunrise.image as HTMLImageElement,0,0,512,256);
            raw=new T.CanvasTexture(c);raw.colorSpace=T.SRGBColorSpace;raw.mapping=T.EquirectangularReflectionMapping;
          } else raw=outdoorRadiance(sun,cloud,dusk);
          const next=this.pmrem.fromEquirectangular(raw);raw.dispose();
          this.scene.environment=next.texture;this.env.dispose();this.env=next;
        }
        this.envKey=envKey;
      }
      this.renderer.toneMappingExposure = state.weather==='storm'?.81:.93+dusk*.05;
      this.rain.visible = ['rain', 'storm'].includes(state.weather);
      this.rainWind.value=state.weather==='storm'?.56:.15;
      this.rain.geometry.setDrawRange(0,state.weather==='storm'?2800:1440);
    }
    this.sky.material.uniforms.time.value+=dt;
    if (this.rain.visible) this.rainTime.value+=dt*(state.weather==='storm'?12.8:8.3);
  }
  render() {
    if(this.quality==='performance'||this.autoLite){
      // Without ambient occlusion, WebGL applies the same tone mapping directly to the output buffer.
      this.renderer.setRenderTarget(null);this.renderer.render(this.scene,this.camera);
    } else this.composer.render();
  }
}
