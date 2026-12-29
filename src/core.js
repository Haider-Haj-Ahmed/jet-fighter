import * as THREE from 'three';
import { WORLD } from './layout.js';

/** Phone or tablet. A laptop with a touch screen keeps mouse and keyboard until the screen is actually touched. */
export const TOUCH = /[?&]touch/.test(location.search) || (navigator.maxTouchPoints > 0 && (matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)));
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Uniforms shared by every material in the game.
export const U = {
  uTime: { value: 0 }, uSunDir: { value: V3(0, 1, 0) }, uSunCol: { value: V3(10, 10, 10) },
  uSkyLUT: { value: null }, uNoise: { value: null }, uHeight: { value: null }, uTShadow: { value: null },
  uCam: { value: V3() }, uFogOn: { value: 0 }, uHaze: { value: 1 }, uCover: { value: 0.45 }, uWind: { value: new THREE.Vector2() },
  uNight: { value: 0 },
};

export const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
// gradient noise with analytic derivatives: x value, yz gradient
vec3 noised(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);
 vec2 ga=h22(i)*2.-1.,gb=h22(i+vec2(1,0))*2.-1.,gc=h22(i+vec2(0,1))*2.-1.,gd=h22(i+vec2(1,1))*2.-1.;
 float a=dot(ga,f),b=dot(gb,f-vec2(1,0)),c=dot(gc,f-vec2(0,1)),d=dot(gd,f-vec2(1,1));
 return vec3(a+u.x*(b-a)+u.y*(c-a)+u.x*u.y*(a-b-c+d),ga+u.x*(gb-ga)+u.y*(gc-ga)+u.x*u.y*(ga-gb-gc+gd)+du*(u.yx*(a-b-c+d)+vec2(b,c)-a));}
float fbm(vec2 p,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*noised(p).x;p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
// tileable versions
float pn(vec2 p,float per){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 #define G2(o) dot(h22(mod(i+o,per)+per*1.37)*2.-1.,f-o)
 return mix(mix(G2(vec2(0,0)),G2(vec2(1,0)),u.x),mix(G2(vec2(0,1)),G2(vec2(1,1)),u.x),u.y);}
float pfbm(vec2 uv,float per,int o){float a=.5,s=0.;for(int i=0;i<o;i++){s+=a*pn(uv*per,per);per*=2.;a*=.5;}return s;}
vec2 pworley(vec2 uv,float per){vec2 p=uv*per,i=floor(p),f=fract(p);float a=9.,b=9.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y),r=o+h22(mod(i+o,per)+per*.71)-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}
 return sqrt(vec2(a,b));}
`;

// Atmosphere, fog and world-scale shadow functions used by scene materials and post effects alike.
export const COMMON = /* glsl */`
uniform float uTime,uFogOn,uHaze,uCover,uNight;uniform vec3 uSunDir,uSunCol,uCam;uniform vec2 uWind;
uniform sampler2D uSkyLUT,uNoise;uniform sampler2D uTShadow;
#define WORLD ${WORLD.toFixed(1)}
#define CBASE 2300.
#define CTOP 4100.
vec2 skyUV(vec3 d){float e=asin(clamp(d.y,-1.,1.))/1.5707963;return vec2(atan(d.z,d.x)/6.2831853+.5,.5+.5*sign(e)*sqrt(abs(e)));}
vec3 skyCol(vec3 d){return textureLod(uSkyLUT,skyUV(d),0.).rgb;}
vec2 worldUV(vec2 xz){return xz/WORLD+.5;}
float cloudCov(vec2 xz){vec2 q=(xz+uWind)/26000.;float a=textureLod(uNoise,q,2.6).r*.68+textureLod(uNoise,q*3.7+.3,3.6).g*.32;return smoothstep(.62-uCover*.55,.95-uCover*.42,a);}
float cloudShadow(vec3 p){if(p.y>CTOP||uSunDir.y<.03)return 1.;float k=max(0.,(CBASE+500.-p.y))/max(uSunDir.y,.12);return 1.-.64*smoothstep(.12,.6,cloudCov(p.xz+uSunDir.xz*k));}
// The shadow map stores the height below which the ground is in a mountain's shadow.
float terrShadow(vec3 p){vec2 u=worldUV(p.xz);if(any(greaterThan(abs(u-.5),vec2(.5))))return 1.;vec2 s=textureLod(uTShadow,u,0.).rg;return smoothstep(s.x-s.y,s.x+s.y,p.y);}
float worldShadow(vec3 p){return terrShadow(p)*cloudShadow(p);}
vec3 fogT(vec3 a,vec3 b){float L=length(b-a);vec2 H=vec2(8500.,1300.);vec2 ha=max(vec2(a.y),0.)/H,hb=max(vec2(b.y),0.)/H,dh=hb-ha;
 vec2 m=mix((exp(-ha)-exp(-hb))/(dh+vec2(lessThan(abs(dh),vec2(1e-3)))),exp(-ha),vec2(lessThan(abs(dh),vec2(1e-3))));
 return exp(-L*(vec3(5.8,13.5,30.)*1e-6*m.x*1.15+uHaze*2.1e-5*m.y));}
vec3 fogCol(vec3 d){d.y=max(d.y*.35,.012);return skyCol(normalize(d));}
vec3 applyFog(vec3 c,vec3 p){vec3 T=fogT(uCam,p);return c*T+fogCol(normalize(p-uCam))*(1.-T);}
`;

const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsMesh = new THREE.Mesh(fsGeo); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
/** Full-screen shader pass. */
export class Pass {
  constructor(frag, uniforms = {}, opt = {}) {
    this.m = new THREE.ShaderMaterial({
      uniforms, depthTest: false, depthWrite: false, glslVersion: opt.mrt ? THREE.GLSL3 : null, defines: opt.defines || {}, blending: opt.blending ?? THREE.NoBlending, toneMapped: false,
      vertexShader: 'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'precision highp float;precision highp sampler3D;varying vec2 vUv;\n' + frag,
    });
    this.u = uniforms;
  }
  render(r, target, layer) {
    const cold = typeof location !== 'undefined' && location.search.includes('cold'); // ?cold measures first-run shader compile cost
    if (cold && !this.t) { const f = this.m.fragmentShader, i = f.lastIndexOf('}'); if (!f.includes('layout(')) this.m.fragmentShader = f.slice(0, i) + `gl_FragColor.r+=${(Math.random() * 1e-9).toExponential(9)};}`; }
    const t0 = performance.now(); fsMesh.material = this.m; r.setRenderTarget(target, layer); r.render(fsScene, fsCam);
    if (cold && !this.t) { const g = r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, target?.texture.type === THREE.FloatType ? g.FLOAT : target?.texture.type === THREE.HalfFloatType ? g.HALF_FLOAT : g.UNSIGNED_BYTE, target?.texture.type === THREE.FloatType ? new Float32Array(4) : target?.texture.type === THREE.HalfFloatType ? new Uint16Array(4) : new Uint8Array(4)); this.t = performance.now() - t0; (window.SLOW ||= []).push([Math.round(this.t), this.m.fragmentShader.slice(-150, -40)]); }
  }
}
export const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });

const LIGHT_CHUNK = (() => {
  let s = THREE.ShaderChunk.lights_fragment_begin;
  const a = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const b = s.indexOf('#pragma unroll_loop_end', a), e = s.indexOf('#endif', b) + 6;
  return s.slice(0, a) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
{ // One sun, two shadow cascades, plus baked mountain shadows and drifting cloud shadows.
  directLight.direction=directionalLights[0].direction; directLight.visible=true;
  float sh=1.;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if(receiveShadow){
    vec2 e0=abs(vDirectionalShadowCoord[0].xy-.5),e1=abs(vDirectionalShadowCoord[1].xy-.5);
    float n0=1.-smoothstep(.42,.49,max(e0.x,e0.y)),n1=1.-smoothstep(.4,.49,max(e1.x,e1.y)),s0=1.,s1=1.;
    if(n0>0.)s0=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,1.,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
    if(n1>0.)s1=mix(1.,getShadow(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,1.,directionalLightShadows[1].shadowBias,directionalLightShadows[1].shadowRadius,vDirectionalShadowCoord[1]),n1);
    sh=mix(1.,s0,n0)*s1; // map 0 holds only the player's jet, map 1 holds the world
  }
  #endif
  sh*=worldShadow(vWPos);
  directLight.color=directionalLights[0].color*sh;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  #ifdef SSS
  { // Subsurface scattering: light wrapping round and leaking through thin or soft material.
    float w=dot(geometryNormal,directLight.direction);
    float wrap=max(0.,(w+.5)/1.5)-max(0.,w);
    float back=pow(saturate(dot(geometryViewDir,-normalize(directLight.direction+geometryNormal*.35))),4.);
    reflectedLight.directDiffuse+=directLight.color*RECIPROCAL_PI*sssCol*(wrap+back*1.6)*sssAmt;
  }
  #endif
}
#endif` + s.slice(e);
})();

let patchId = 0;
/** Give a built-in three.js material the shared sun, shadows and fog, plus optional shader hooks. */
export function patch(mat, o = {}) {
  const id = 'p' + (o.key || patchId++);
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, o.uniforms || {});
    let v = sh.vertexShader, f = sh.fragmentShader;
    v = v.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\n' + (o.vpars || ''));
    if (o.vnormal) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vnormal);
    if (o.vert) v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vert);
    v = v.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp4=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      wp4=instanceMatrix*wp4;
      #endif
      vWPos=(modelMatrix*wp4).xyz; }`);
    const pre = '#include <common>\nvarying vec3 vWPos;\n' + (o.sss ? '#define SSS\n' : '') + COMMON + (o.pars || '');
    f = f.replace('#include <common>', pre);
    f = f.replace('#include <map_fragment>', (o.sss ? 'vec3 sssCol=vec3(0.);float sssAmt=0.;\n' : '') + '#include <map_fragment>\n');
    if (o.color) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.color);
    if (o.rough) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.rough);
    if (o.normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.normal);
    if (o.emissive) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.emissive);
    f = f.replace('#include <lights_fragment_begin>', LIGHT_CHUNK);
    if (o.ao) f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + o.ao);
    f = f.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if(uFogOn>.5)gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWPos);
      ${o.own ? 'gl_FragColor.a=0.;' : ''}`); // alpha 0 marks the player's jet: it is excluded from motion blur
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => id;
  return mat;
}
export const std = (p, o) => patch(new THREE.MeshStandardMaterial(p), o || { key: 'std' });
export const stdOwn = (p, o = {}) => patch(new THREE.MeshStandardMaterial(p), { key: 'own', own: true, ...o });

/** Texture from a 2D canvas painter. */
export function canvasTex(w, h, draw, srgb = true) {
  const k = TOUCH && Math.max(w, h) >= 1024 ? .5 : 1, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w * k; c.height = h * k; g.scale(k, k); draw(g, w, h); // half-size on phones to save memory
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
/** Tangent-space normal map computed from a painted height map. */
export function normalFrom(tex, strength = 2) {
  const src = tex.image, w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), o = g.createImageData(w, h);
  const H = (x, y) => d[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    o.data[i] = (dx * l * .5 + .5) * 255; o.data[i + 1] = (dy * l * .5 + .5) * 255; o.data[i + 2] = (l * .5 + .5) * 255; o.data[i + 3] = 255;
  }
  g.putImageData(o, 0, 0); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
