// Procedural world: height field, normals + ambient occlusion, biomes, roads, material textures and cloud noise. All on the GPU.
import * as THREE from 'three';
import { Pass, rt, NOISE, U, clamp } from './core.js';
import { WORLD, PADS, ROADS, CARRIER } from './layout.js';

export const HN = 2048;
const TEX = WORLD / HN;
export const hmap = { data: null, bio: null };

const HEIGHT = NOISE + /* glsl */`
#define NP ${PADS.length}
uniform vec4 uPads[NP];uniform float uPadR[NP];uniform float uPadH[NP];
// Branching gullies: cosine stripes aligned with the slope, blended between cells.
vec3 gully(vec2 p,vec2 dir){vec2 ip=floor(p),fp=fract(p);vec3 va=vec3(0);float wt=0.;
 for(int i=-2;i<=1;i++)for(int j=-2;j<=1;j++){vec2 o=vec2(i,j),h=h22(ip-o)*.5,pp=fp+o-h;float d=dot(pp,pp),w=exp(-d*2.);wt+=w;float m=dot(pp,dir);va+=vec3(cos(m*6.2832),-sin(m*6.2832)*dir)*w;}return va/wt;}
float rawHeight(vec2 w){
 vec2 p=w/1000.;vec2 warp=vec2(fbm(p*.09+3.1,4),fbm(p*.09+17.7,4));
 float r=length(w-vec2(-1500.,-1500.))/1000.;
 float land=1.-smoothstep(12.5,20.5,r+warp.x*11.+fbm(p*.33,5)*5.);
 land*=1.-.95*(1.-smoothstep(4.5,8.5,length(p-vec2(${CARRIER.x / 1000},${CARRIER.z / 1000}))));
 float mz=smoothstep(-.12,.42,fbm(p*.085+vec2(5.3,1.7),4)*1.5+clamp(-(p.y+5.)/15.,-.7,.5)+smoothstep(8.,16.,-p.x)*.12);
 vec3 n=vec3(0);{float a=1.,f=1.;vec2 q=(p+warp*2.4)*.21;for(int i=0;i<4;i++){vec3 d=noised(q*f+float(i)*7.3);n+=d*a*vec3(1,f,f);a*=.42;f*=2.05;}}
 float base=n.x*.62+.5;
 vec2 dir=n.zy*vec2(1.,-1.)*1.7;vec3 e=vec3(0);{float a=.5,f=1.;vec2 q=(p+warp*2.4)*1.05;for(int i=0;i<5;i++){e+=gully(q*f,dir+e.zy*vec2(1.,-1.)*1.3)*a*vec3(1,f,f);a*=.46;f*=2.;}}
 float ridge=1.-abs(noised((p+warp*3.)*.17+9.).x)*2.;ridge=pow(clamp(ridge,0.,1.),2.2);
 float mtn=(base*.62+ridge*.55)*2050.+e.x*330.*smoothstep(.12,.75,base);
 float hills=35.+110.*(fbm(p*.42+4.,5)+.45)+e.x*26.;
 float plains=24.+26.*(fbm(p*.6,4)+.4);
 float hl=smoothstep(-.12,.3,fbm(p*.16+31.,3));
 float h=mix(mix(plains,hills,hl),max(mtn,40.),mz);
 h*=mix(.35,1.,smoothstep(0.,.9,land));
 return mix(-75.,h,smoothstep(0.02,.42,land));}
float padMask(int i,vec2 w,float grow){vec4 a=uPads[i];float c=cos(uPadR[i]),s=sin(uPadR[i]);vec2 q=w-a.xy;q=vec2(c*q.x-s*q.y,s*q.x+c*q.y);vec2 d=abs(q)-a.zw;float sd=length(max(d,0.))+min(max(d.x,d.y),0.);return 1.-smoothstep(0.,grow,sd);}
float height(vec2 w){float h=rawHeight(w);for(int i=0;i<NP;i++){float m=padMask(i,w,900.);h=mix(h,uPadH[i],m*m*(3.-2.*m));}return h;}
`;

export function generate(r) {
  const padU = { uPads: { value: PADS.map(p => new THREE.Vector4(p[0], p[1], p[2], p[3])) }, uPadR: { value: PADS.map(p => p[4]) }, uPadH: { value: PADS.map(() => 0) } };
  // 1. What height is each pad naturally at?
  // Heights travel as 24-bit numbers in ordinary colour, because many phones cannot render to or read back float textures.
  const fl = { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, PACK = 'vec4 packH(float h){float v=clamp((h+200.)/4400.,0.,.999999);vec3 e=fract(v*vec3(1.,255.,65025.));e.xy-=e.yz/255.;return vec4(e,1.);}', un = (b, i) => (b[i] + b[i + 1] / 255 + b[i + 2] / 65025) / 255 * 4400 - 200;
  const probe = rt(PADS.length, 1, fl);
  new Pass(HEIGHT + PACK + 'void main(){int i=int(gl_FragCoord.x);gl_FragColor=packH(rawHeight(uPads[i].xy));}', padU).render(r, probe);
  const pb = new Uint8Array(PADS.length * 4); r.readRenderTargetPixels(probe, 0, 0, PADS.length, 1, pb); probe.dispose();
  padU.uPadH.value = PADS.map((p, i) => clamp(un(pb, i * 4), 16, 420));
  hmap.padH = padU.uPadH.value;

  // 2. Height field, read back for physics.
  const big = rt(HN, HN, fl);
  new Pass(HEIGHT + PACK + `void main(){gl_FragColor=packH(height((vUv-.5)*${WORLD}.));}`, padU).render(r, big);
  const data = new Float32Array(HN * HN), strip = new Uint8Array(HN * 256 * 4);
  for (let y = 0; y < HN; y += 256) { r.readRenderTargetPixels(big, 0, y, HN, 256, strip); for (let i = 0; i < HN * 256; i++) data[y * HN + i] = un(strip, i * 4); }
  big.dispose(); hmap.data = data;
  const ht = new THREE.DataTexture(data, HN, HN, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true;
  U.uHeight.value = ht;

  // 3. Normals (rg), ambient occlusion from the horizon (b), concavity (a).
  const H = `uniform sampler2D uHeight;float H(vec2 u){vec2 p=u*${HN}.-.5;ivec2 i=ivec2(floor(p));vec2 f=fract(p);ivec2 m=ivec2(${HN - 1});
   float a=texelFetch(uHeight,clamp(i,ivec2(0),m),0).r,b=texelFetch(uHeight,clamp(i+ivec2(1,0),ivec2(0),m),0).r,c=texelFetch(uHeight,clamp(i+ivec2(0,1),ivec2(0),m),0).r,d=texelFetch(uHeight,clamp(i+1,ivec2(0),m),0).r;return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}`;
  const nrm = rt(HN, HN, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  new Pass(H + `void main(){float e=1./${HN}.;float h=H(vUv);vec2 g=vec2(H(vUv-vec2(e,0))-H(vUv+vec2(e,0)),H(vUv-vec2(0,e))-H(vUv+vec2(0,e)))/${(2 * TEX).toFixed(4)};vec3 n=normalize(vec3(g.x,1.,g.y));
   float ao=0.,cv=0.;for(int a=0;a<8;a++){float t=float(a)*.7854+.2;vec2 d=vec2(cos(t),sin(t));float m=0.;for(int s=1;s<=6;s++){float k=float(s*s)*1.3;float dh=H(vUv+d*e*k)-h;m=max(m,dh/(k*${TEX.toFixed(3)}));if(s==2)cv+=dh;}ao+=1.-m/sqrt(1.+m*m);}
   gl_FragColor=vec4(n.x,n.z,ao/8.,cv/8.);}`, { uHeight: U.uHeight }).render(r, nrm);

  // 4. Biomes: forest density, aridity, signed road distance, snow line offset.
  const segs = []; for (const road of ROADS) for (let i = 1; i < road.length; i++) segs.push(new THREE.Vector4(...road[i - 1], ...road[i]));
  const bio = rt(HN / 2, HN / 2);
  new Pass(HEIGHT + H + `uniform sampler2D uNrm;uniform vec4 uSeg[${segs.length}];void main(){vec2 w=(vUv-.5)*${WORLD}.;vec2 p=w/1000.;float h=H(vUv);vec4 n=texture(uNrm,vUv);float sl=length(n.xy);
   float arid=smoothstep(.0,.55,fbm(p*.07+40.,3)*1.2+(-p.x-4.)/16.+.1);
   float f=smoothstep(.0,.16,fbm(p*.45+11.,5)+.05-arid*.55)*(1.-smoothstep(.42,.62,sl))*(1.-smoothstep(900.,1250.,h+fbm(p*2.,3)*300.))*smoothstep(8.,20.,h);
   float best=1e9,sd=200.;for(int i=0;i<${segs.length};i++){vec4 s=uSeg[i];vec2 a=w-s.xy,b=s.zw-s.xy;float t=clamp(dot(a,b)/dot(b,b),0.,1.);vec2 q=a-b*t;float d=length(q);if(d<best){best=d;sd=d*(b.x*a.y-b.y*a.x>0.?1.:-1.);}}
   f*=smoothstep(22.,60.,best);for(int i=0;i<NP;i++)f*=1.-padMask(i,w,160.);
   gl_FragColor=vec4(f,arid,clamp(sd,-200.,200.),fbm(p*.9+70.,4));}`, { ...padU, uHeight: U.uHeight, uNrm: { value: nrm.texture }, uSeg: { value: segs } }).render(r, bio);
  const BN = HN / 2, hb = new Uint8Array(BN * BN * 4), rb = rt(BN, BN, fl); new Pass('uniform sampler2D uB;void main(){gl_FragColor=vec4(texture(uB,vUv).rg,0.,1.);}', { uB: { value: bio.texture } }).render(r, rb); r.readRenderTargetPixels(rb, 0, 0, BN, BN, hb); rb.dispose();
  const fo = new Float32Array(BN * BN); for (let i = 0; i < fo.length; i++) fo[i] = hb[i * 4] / 255;
  hmap.bio = fo;
  hmap.arid = new Float32Array(BN * BN); for (let i = 0; i < fo.length; i++) hmap.arid[i] = hb[i * 4 + 1] / 255;

  // 5. Mountain shadow map, re-baked when the sun moves.
  const sh = rt(1024, 1024);
  const shPass = new Pass(H + `uniform vec3 uS;void main(){vec2 d=normalize(uS.xz+1e-5);float t=max(uS.y,.02)/max(length(uS.xz),1e-3);float m=-500.,k=0.;float s=70.;
   for(int i=0;i<150;i++){float h=H(vUv+d*s/${WORLD}.)-s*t;if(h>m){m=h;k=s;}s*=1.028;s+=16.;if(s*t>2600.)break;}gl_FragColor=vec4(m,4.+k*.016,0,1);}`, { uHeight: U.uHeight, uS: { value: new THREE.Vector3() } });
  U.uTShadow.value = sh.texture;
  return { nrm: nrm.texture, bio: bio.texture, bakeShadow(sun) { shPass.u.uS.value.copy(sun); shPass.render(r, sh); } };
}

/** Ground height, matching the B-spline used by the terrain vertex shader. */
export function groundH(x, z) {
  const u = (x / WORLD + .5) * HN - .5, v = (z / WORLD + .5) * HN - .5;
  if (u < 2 || v < 2 || u > HN - 4 || v > HN - 4) return -75;
  const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, d = hmap.data;
  const wx = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6];
  const wy = [(1 - g) ** 3 / 6, (3 * g ** 3 - 6 * g * g + 4) / 6, (-3 * g ** 3 + 3 * g * g + 3 * g + 1) / 6, g ** 3 / 6];
  let s = 0; for (let b = 0; b < 4; b++) { const o = (j + b - 1) * HN + i - 1; s += wy[b] * (d[o] * wx[0] + d[o + 1] * wx[1] + d[o + 2] * wx[2] + d[o + 3] * wx[3]); }
  return s;
}
export function groundN(x, z, e = 6, out = new THREE.Vector3()) { return out.set(groundH(x - e, z) - groundH(x + e, z), 2 * e, groundH(x, z - e) - groundH(x, z + e)).normalize(); }
export function forestAt(x, z) { const B = HN / 2, i = Math.floor((x / WORLD + .5) * B), j = Math.floor((z / WORLD + .5) * B); return i < 0 || j < 0 || i >= B || j >= B ? 0 : hmap.bio[j * B + i]; }

/** Tiling material library: 6 layers of albedo+height and normal+roughness+occlusion. */
export function makeMaterials(r, size = 512) {
  const o = { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 };
  const alb = new THREE.WebGLArrayRenderTarget(size, size, 6, o), nrm = new THREE.WebGLArrayRenderTarget(size, size, 6, o);
  const hsrc = NOISE + /* glsl */`uniform int uL;
  float HT(vec2 u){
   if(uL==0){float b=pfbm(u+pfbm(u,8.,3)*.02,24.,5);return .5+b*.75+.25*pn(vec2(u.x*160.,u.y*160.),160.);}          // grass
   if(uL==1){float w=pworley(u,40.).x;float peb=smoothstep(.34,.05,w)*step(.55,h21(floor(u*40.)));return .42+pfbm(u,10.,6)*.7+peb*.32;} // dirt & pebbles
   if(uL==2){vec2 q=u+vec2(pfbm(u,4.,4),pfbm(u+.5,4.,4))*.09;vec2 w=pworley(q,7.),w2=pworley(q,19.);float s=abs(pn(vec2(q.x*4.,q.y*26.),0.+52.));return .2+(w.y-w.x)*.42+(w2.y-w2.x)*.22+pfbm(q,16.,5)*.55+s*.2;} // rock
   if(uL==3){float d=pfbm(u,5.,4);float rip=sin((u.y*14.+d*1.6+sin(u.x*6.2832)*.12)*6.2832)*.5+.5;return .5+d*.55+rip*.07+pfbm(u,64.,3)*.13;} // snow: white sheet + layered noise
   if(uL==4){float m=0.;for(int k=0;k<2;k++){float per=k==0?11.:17.;vec2 w=pworley(u+float(k)*.37,per);m=max(m,sqrt(max(0.,1.-w.x*w.x*2.3))*(k==0?1.:.82));}return m*.8+pfbm(u,60.,3)*.3;} // forest canopy
   vec2 w=pworley(u,70.);float cr=pworley(u+pfbm(u,6.,4)*.06,5.).y-pworley(u+pfbm(u,6.,4)*.06,5.).x;return .55+pfbm(u,90.,3)*.35-w.x*.14-.5*(1.-smoothstep(0.,.018,cr))*step(.5,pfbm(u,3.,2)+.5);} // asphalt / concrete
  void main(){gl_FragColor=vec4(HT(vUv),0.,0.,1.);}`;
  const src = NOISE + /* glsl */`uniform int uL,uM;uniform sampler2D uH;float HT(vec2 u){return textureLod(uH,u,0.).r;}
  void main(){vec2 u=vUv;float h=clamp(HT(u),0.,1.);
   if(uM==0){vec3 c;float n=pfbm(u+.3,6.,5),n2=pfbm(u+.7,40.,4);
    if(uL==0)c=mix(vec3(.052,.075,.022),vec3(.135,.155,.052),clamp(h+n*.6,0.,1.))+vec3(.05,.035,.0)*max(0.,n2+n)*1.2;
    else if(uL==1)c=mix(vec3(.17,.115,.07),vec3(.36,.27,.175),clamp(h+n*.5,0.,1.));
    else if(uL==2)c=mix(vec3(.075,.068,.062),vec3(.27,.25,.225),clamp(h*.9+n*.45,0.,1.))+vec3(.05,.025,.0)*max(0.,n);
    else if(uL==3)c=vec3(.80,.84,.90)+(h-.5)*.16;
    else if(uL==4)c=mix(vec3(.016,.026,.010),vec3(.092,.126,.038),h*h)*(1.+n*.8);
    else c=vec3(.115,.115,.118)*(.75+h*.45+n*.35);
    gl_FragColor=vec4(sqrt(max(c,0.)),h);}
   else{float e=1./${size}.;float s=uL==3?5.:uL==4?11.:uL==5?3.:uL==1?6.:8.;vec2 g=vec2(HT(u-vec2(e,0))-HT(u+vec2(e,0)),HT(u-vec2(0,e))-HT(u+vec2(0,e)))*s;
    vec3 N=normalize(vec3(g,1.));float ao=0.;for(int k=0;k<8;k++){float t=float(k)*.7854;ao+=max(0.,HT(u+vec2(cos(t),sin(t))*e*6.)-h);}
    float ro=uL==0?.93:uL==1?.95:uL==2?.78+.2*h:uL==3?.5+.3*h:uL==4?.96:.72+.2*h;
    gl_FragColor=vec4(N.xy*.5+.5,ro,clamp(1.-ao*.42,0.,1.));}}`;
  const ht = rt(size, size, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), hp = new Pass(hsrc, { uL: { value: 0 } }), p = new Pass(src, { uL: { value: 0 }, uM: { value: 0 }, uH: { value: ht.texture } });
  for (let l = 0; l < 6; l++) { hp.u.uL.value = p.u.uL.value = l; hp.render(r, ht); for (let m = 0; m < 2; m++) { p.u.uM.value = m; p.render(r, m ? nrm : alb, l); } }
  // General purpose tiling noise: r,g fbm, b worley, a fine grain.
  const n2 = rt(512, 512, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  new Pass(NOISE + 'void main(){vec2 u=vUv;gl_FragColor=vec4(.5+pfbm(u,5.,7)*.95,.5+pfbm(u+.37,9.,6)*.95,pworley(u,16.).x,.5+pfbm(u,64.,3));}').render(r, n2);
  U.uNoise.value = n2.texture;
  // Water ripples: normal xy in rg.
  const wn = rt(512, 512, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  new Pass(NOISE + `float W(vec2 u){float s=0.;float a=.5,p=6.;for(int i=0;i<5;i++){s+=a*(1.-abs(pn(u*p+float(i)*3.1,p))*2.);p*=2.;a*=.48;}return s;}void main(){float e=1./512.;vec2 g=vec2(W(vUv-vec2(e,0))-W(vUv+vec2(e,0)),W(vUv-vec2(0,e))-W(vUv+vec2(0,e)))*7.;gl_FragColor=vec4(normalize(vec3(g,1.))*.5+.5,W(vUv)*.6);}`).render(r, wn);
  // 3D cloud noise.
  const N3 = 64, c3 = new THREE.WebGL3DRenderTarget(N3, N3, N3, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  c3.texture.wrapR = THREE.RepeatWrapping;
  const cp = new Pass(NOISE + `uniform float uZ;
   float w3(vec3 p,float per){p*=per;vec3 i=floor(p),f=fract(p);float m=9.;for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 o=vec3(x,y,z),r=o+h33(mod(i+o,per)+per)-f;m=min(m,dot(r,r));}return 1.-min(1.,sqrt(m));}
   float g3(vec3 p,float per){p*=per;vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);float r=0.;for(int k=0;k<8;k++){vec3 o=vec3(k&1,(k>>1)&1,(k>>2)&1);vec3 w=mix(1.-u,u,o);r+=w.x*w.y*w.z*dot(h33(mod(i+o,per)+per*3.)*2.-1.,f-o);}return r;}
   void main(){vec3 p=vec3(vUv,uZ);float pr=0.,a=.5,f=4.;for(int i=0;i<4;i++){pr+=a*g3(p,f);f*=2.;a*=.5;}pr=.5+pr*.9;float a1=w3(p,4.),b1=w3(p,8.),c1=w3(p,16.);float w=a1*.6+b1*.28+c1*.12;
    gl_FragColor=vec4(clamp((pr-(1.-w)*.55)/(1.-(1.-w)*.55)+.18,0.,1.),w,b1*.6+c1*.4,w3(p,12.));}`, { uZ: { value: 0 } });
  for (let z = 0; z < N3; z++) { cp.u.uZ.value = (z + .5) / N3; cp.render(r, c3, z); }
  r.setRenderTarget(null);
  return { alb: alb.texture, nrm: nrm.texture, water: wn.texture, cloud: c3.texture };
}
