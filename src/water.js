// Ocean: Gerstner swell, planar reflections, depth-based absorption, subsurface glow in the crests, shoreline foam.
import * as THREE from 'three';
import { patch, U, rt, NOISE } from './core.js';
import { HN } from './gen.js';
import { WORLD, CARRIER } from './layout.js';

const WAVES = /* glsl */`
uniform float uTimeW;
vec4 swell(vec2 p,float d){vec3 o=vec3(0);float f=0.;vec4 A=vec4(.34,.2,.12,.07),K=vec4(.052,.093,.17,.31);vec2 D[4];D[0]=vec2(.83,.56);D[1]=vec2(.45,.89);D[2]=vec2(.98,-.2);D[3]=vec2(-.25,.97);
 for(int i=0;i<4;i++){float a=A[i]*(1.-smoothstep(60./K[i]*.3,190./K[i]*.4,d));float ph=dot(D[i],p)*K[i]-uTimeW*sqrt(9.81*K[i]);o.y+=a*sin(ph);o.xz-=D[i]*a*.7*cos(ph)*-1.*.8;f+=a*sin(ph);}return vec4(o,f);}
`;
export class Water {
  constructor(lib) {
    const R = 150, S = 160, pos = [], idx = [];
    for (let r = 0; r <= R; r++) { const d = r === 0 ? 0 : 3 * (Math.pow(1.0665, r) - 1) * 1.0; for (let s = 0; s < S; s++) { const a = s / S * Math.PI * 2; pos.push(Math.cos(a) * d, 0, Math.sin(a) * d); } }
    for (let r = 0; r < R; r++) for (let s = 0; s < S; s++) { const a = r * S + s, b = r * S + (s + 1) % S, c = a + S, d = b + S; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx);
    this.rt = rt(640, 360, { depthBuffer: true }); this.cam = new THREE.PerspectiveCamera(); this.M = { value: new THREE.Matrix4() }; this.on = { value: 0 };
    const m = new THREE.MeshStandardMaterial({ color: 0, roughness: .1, metalness: 0, transparent: true });
    patch(m, {
      key: 'water', sss: true, uniforms: { uTimeW: U.uTime, uWN: { value: lib.water }, uRefl: { value: this.rt.texture }, uReflM: this.M, uReflOn: this.on, uHeight: U.uHeight },
      vpars: WAVES + 'uniform vec3 uCam;varying float vCr;', vert: `{vec2 w=transformed.xz+uCam.xz;float d=length(transformed.xz);vec4 s=swell(w,d);transformed=vec3(w.x+s.x,s.y,w.y+s.z);vCr=s.w;}`,
      pars: NOISE + `uniform sampler2D uWN,uRefl;uniform highp sampler2D uHeight;uniform mat4 uReflM;uniform float uReflOn;varying float vCr;
       float HB(vec2 w){vec2 p=worldUV(w)*${HN}.-.5;if(any(lessThan(p,vec2(1.)))||any(greaterThan(p,vec2(${HN - 3}.))))return -75.;ivec2 i=ivec2(floor(p));vec2 f=fract(p);return mix(mix(texelFetch(uHeight,i,0).r,texelFetch(uHeight,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uHeight,i+ivec2(0,1),0).r,texelFetch(uHeight,i+1,0).r,f.x),f.y);}
       vec3 wN,wRef;float wF,wFoam,wRo,wD;`,
      color: `{vec2 w=vWPos.xz;float d=length(vWPos-uCam);vec2 t=uTime*vec2(.021,.013);
       vec4 a=texture(uWN,w/19.+t*1.7),b=texture(uWN,vec2(-w.y,w.x)/47.-t),c=texture(uWN,w/260.+t*.2),e=texture(uWN,vec2(w.y,-w.x)/1100.+t*.05);
       vec2 g=(a.xy*2.-1.)*.42*(1.-smoothstep(150.,1300.,d))+(b.xy*2.-1.)*.5*(1.-smoothstep(600.,5000.,d))+(c.xy*2.-1.)*.34+(e.xy*2.-1.)*.22;g*=mix(.62,.3,smoothstep(300.,9000.,d));
       wN=normalize(vec3(g.x,1.,g.y));wD=max(0.,-HB(w)+vCr);vec3 V=normalize(uCam-vWPos);vec3 fn=normalize(mix(vec3(0,1,0),wN,.75));wF=.02+.98*pow(1.-max(dot(fn,V),.02),5.);wF=min(wF,.72);
       vec3 Rv=reflect(-V,normalize(mix(vec3(0,1,0),wN,.55)));Rv.y=abs(Rv.y)+.02;vec3 sk=skyCol(normalize(Rv));wRef=sk;
       if(uReflOn>.001){vec4 p=uReflM*vec4(vWPos.x,0.,vWPos.z,1.);vec2 u=p.xy/p.w+wN.xz*vec2(.06,.13)*clamp(40./sqrt(d+60.),.6,2.);vec4 r=texture(uRefl,clamp(u,.002,.998));wRef=mix(sk,r.rgb,uReflOn*(1.-smoothstep(9000.,22000.,d)));}
       float sh=worldShadow(vWPos);vec3 Lgt=uSunCol*max(uSunDir.y,.0)*sh+skyCol(vec3(0,1,0))*2.4;
       vec3 body=mix(vec3(.004,.021,.034),vec3(.012,.082,.078),exp(-wD*.10))*Lgt*.55;
       float cr=smoothstep(-.1,.6,vCr+(a.a-.5)*.4);vec2 Lf=normalize(uSunDir.xz+1e-4);float bl=pow(clamp(dot(-V.xz,Lf)*.5+.5,0.,1.),3.);body+=vec3(.01,.12,.1)*uSunCol*sh*cr*bl*.10*(1.-smoothstep(100.,1200.,d)); // light scattering through thin crests
       float fm=texture(uNoise,w/23.+t*2.).r*.55+texture(uNoise,w/6.3-t*3.).a*.45;float sw=sin(uTime*.55-wD*1.7+texture(uNoise,w/140.).r*7.)*.5+.5;
       wFoam=(1.-smoothstep(.0,1.7+sw*1.5,wD))*smoothstep(.36,.62,fm+.16*sw);wFoam+=smoothstep(.70,.86,texture(uNoise,w/210.+t*.8).r*.55+fm*.55)*.26*(1.-smoothstep(500.,4500.,d));
       vec2 cq=w-vec2(${CARRIER.x}.,${CARRIER.z}.);float hx=21.*(1.-pow(clamp(abs(cq.y)/172.,0.,1.),4.)*.8);float hd=length(max(vec2(abs(cq.x)-hx,abs(cq.y)-164.),0.));wFoam+=(1.-smoothstep(0.,5.+fm*8.,hd))*smoothstep(.36,.66,fm)*.5;
       wFoam=clamp(wFoam,0.,1.);diffuseColor.rgb=vec3(.75,.8,.82)*wFoam;diffuseColor.a=max(clamp(1.-exp(-wD*.42),0.,1.),wFoam);diffuseColor.a=max(diffuseColor.a,wF);totalEmissiveRadiance+=body*(1.-wF)*(1.-wFoam);wRo=mix(.09,.26,smoothstep(100.,6000.,d));}`,
      rough: 'roughnessFactor=mix(wRo,.9,wFoam);', normal: 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);sssCol=vec3(.3,.6,.55)*wFoam;sssAmt=.4;',
      ao: 'reflectedLight.indirectSpecular=wRef*wF*(1.-wFoam);',
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 5;
  }
  /** Render the mirrored world for planar reflections. */
  reflect(r, scene, cam, hide, before) {
    const k = 1 - Math.min(1, Math.max(0, (cam.position.y - 900) / 900)); this.on.value = k; if (k <= 0 || !this.enabled) { this.on.value = 0; return; }
    const c = this.cam; c.copy(cam, false); c.layers.mask = cam.layers.mask; c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false;

    const q = cam.quaternion, p = cam.position; c.position.set(p.x, -p.y, p.z); c.quaternion.set(-q.x, q.y, -q.z, q.w);
    // The lookup matrix below projects points on the water plane with this same camera, so orientation cancels out.
    c.matrixWorld.compose(c.position, c.quaternion, new THREE.Vector3(1, 1, 1)); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.projectionMatrix.copy(cam.projectionMatrix);
    this.M.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Oblique near plane so nothing under the surface leaks into the mirror.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), .3).applyMatrix4(c.matrixWorldInverse), e = c.projectionMatrix.elements, cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant);
    const qv = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(qv)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const sa = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    U.uFogOn.value = 1; before?.(c); r.setRenderTarget(this.rt); r.clear(); r.render(scene, c); U.uFogOn.value = 0; r.shadowMap.autoUpdate = sa; hide.forEach((o, i) => o.visible = vis[i]);
  }
}
