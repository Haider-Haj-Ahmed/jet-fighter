// Continuous-LOD terrain: a quadtree picks patches, the GPU displaces and morphs them, and one shader layers every ground material.
import * as THREE from 'three';
import { patch, U, NOISE } from './core.js';
import { WORLD, AIRFIELD, PADS } from './layout.js';
import { HN, hmap } from './gen.js';

const G = 32, LEAF = 256, LEVELS = 9, MAXP = 700;
export const HEIGHT_GLSL = /* glsl */`
uniform highp sampler2D uHeight;
float terrainH(vec2 xz){vec2 p=(xz/${WORLD.toFixed(1)}+.5)*${HN}.-.5;vec2 i=floor(p),f=p-i,g=1.-f;ivec2 b=ivec2(i)-1;ivec2 m=ivec2(${HN - 1});
 vec4 wx=vec4(g.x*g.x*g.x,3.*f.x*f.x*f.x-6.*f.x*f.x+4.,-3.*f.x*f.x*f.x+3.*f.x*f.x+3.*f.x+1.,f.x*f.x*f.x)/6.;
 vec4 wy=vec4(g.y*g.y*g.y,3.*f.y*f.y*f.y-6.*f.y*f.y+4.,-3.*f.y*f.y*f.y+3.*f.y*f.y+3.*f.y+1.,f.y*f.y*f.y)/6.;
 float s=0.;for(int y=0;y<4;y++){vec4 r;for(int x=0;x<4;x++)r[x]=texelFetch(uHeight,clamp(b+ivec2(x,y),ivec2(0),m),0).r;s+=wy[y]*dot(r,wx);}return s;}
`;

const SURF = NOISE + /* glsl */`
uniform sampler2D uNrmMap,uBio,uGlyph;uniform mediump sampler2DArray uAlb,uNrmA;uniform vec4 uPads[${PADS.length}];uniform float uPadR[${PADS.length}];
vec3 tAlb,tN,tSss;float tRo,tAo,tSssA;
uniform float uLow;vec2 gX,gY;struct Lay{vec3 a;float h;vec3 n;float r;float o;};
Lay lay(float i,vec2 w,float s0,float s1,float fd){Lay l;vec2 u=w/s0,v=vec2(.8*w.x-.6*w.y,.6*w.x+.8*w.y)/s1;
 vec2 vx=vec2(.8*gX.x-.6*gX.y,.6*gX.x+.8*gX.y)/s1,vy=vec2(.8*gY.x-.6*gY.y,.6*gY.x+.8*gY.y)/s1;
 vec4 b=textureGrad(uAlb,vec3(v,i),vx,vy),m=vec4(.5,.5,.8,1.),a=b,n=m;
 if(fd<.985){a=textureGrad(uAlb,vec3(u,i),gX/s0,gY/s0);n=textureGrad(uNrmA,vec3(u,i),gX/s0,gY/s0);if(uLow<.5)m=textureGrad(uNrmA,vec3(v,i),vx,vy);}else m=textureGrad(uNrmA,vec3(v,i),vx,vy);
 float k=.35+.65*fd;a.rgb*=a.rgb;b.rgb*=b.rgb;l.a=mix(a.rgb,b.rgb,k);l.h=mix(a.a,b.a,k);l.n=vec3((n.xy*2.-1.)*(1.-fd)+(m.xy*2.-1.)*(.35+.5*fd),1.);l.r=mix(n.z,m.z,k);l.o=mix(n.w,m.w,k);return l;}
Lay mixL(Lay a,Lay b,float t){float k=clamp((t*1.7-.35)+(b.h-a.h)*.55*step(.001,t)*step(t,.999),0.,1.);k=mix(t,k,.75);if(t<=.001)k=0.;if(t>=.999)k=1.;a.a=mix(a.a,b.a,k);a.h=mix(a.h,b.h,k);a.n=mix(a.n,b.n,k);a.r=mix(a.r,b.r,k);a.o=mix(a.o,b.o,k);return a;}
float box(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float ln(float d,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(d));}
void surf(){
 vec2 w=vWPos.xz,uv=worldUV(w);gX=dFdx(w);gY=dFdy(w);float dist=length(vWPos-uCam),h=vWPos.y;
 vec4 nm=texture(uNrmMap,uv);vec3 n=normalize(vec3(nm.x,sqrt(max(.02,1.-dot(nm.xy,nm.xy))),nm.y));vec4 bio=texture(uBio,uv);
 vec4 m1=texture(uNoise,w/3100.),m2=texture(uNoise,w/430.),m3=texture(uNoise,w/47.);
 float fd=smoothstep(40.,700.,dist),slope=1.-n.y,brk=(m2.r-.5)*.5+(m3.r-.5)*.3;
 float rock=smoothstep(.16,.34,slope+brk*.28+smoothstep(700.,1500.,h)*.08);
 float dirt=clamp(smoothstep(.25,.75,bio.g+brk*.9)+smoothstep(7.,2.5,h+brk*6.)+smoothstep(.05,.15,slope+brk*.1)*.35+smoothstep(.68,.86,m2.g+m3.g*.2)*.5,0.,1.);
 float forest=smoothstep(.25,.6,bio.r+brk*.75);
 float snow=smoothstep(-90.,130.,h-1020.-bio.a*330.-n.z*260.+brk*300.-slope*240.);
 Lay L;tSss=vec3(0);tSssA=0.;
 if(dirt<.999){L=lay(0.,w,6.,97.,fd);L.a*=mix(vec3(.8,.92,.8),vec3(1.38,1.18,.82),smoothstep(.35,.68,m1.r+brk*.4));L.a*=.72+m1.g*.55;tSss=L.a*vec3(1.1,1.35,.35);tSssA=.55*(1.-dirt);}
 else L.h=0.;
 if(dirt>.03){Lay D=lay(1.,w,7.,140.,fd);D.a*=mix(vec3(.82,.84,.86),mix(vec3(1.2,1.0,.82),vec3(1.32,1.22,1.),smoothstep(6.,3.,h)),max(bio.g,smoothstep(8.,4.,h)));D.a*=.78+m1.r*.45;if(dirt>=.999)L=D;else L=mixL(L,D,dirt);}
 if(forest>.02){Lay F=lay(4.,w,95.,210.,.25);float nr=smoothstep(900.,250.,dist);F.a=mix(F.a*(.75+m1.g*.6),vec3(.045,.043,.024)*(.6+m3.r),nr);F.n=mix(F.n*vec3(1.5,1.5,1.),vec3(L.n.xy*.6,1.),nr);F.h=.6;F.o=mix(F.o,L.o,nr);L=mixL(L,F,forest);tSssA=mix(tSssA,.35,forest);tSss=mix(tSss,F.a*vec3(1.2,1.4,.4),forest);}
 if(rock>.03){Lay R=lay(2.,abs(n.x)>abs(n.z)?w.yx*vec2(1.,0.)+vec2(0.,h)+vec2(w.x*.0,w.x*.25):vec2(w.x,h+w.y*.25),17.,190.,fd*.8);R.a*=mix(vec3(.92,.95,1.),vec3(1.5,1.08,.74),bio.g*.85+smoothstep(.55,.75,m1.g)*.25);float strat=texture(uNoise,vec2(w.x*.00011,h*.0061+m2.r*.13)).r;R.a*=.62+strat*.8;L=mixL(L,R,rock);tSssA*=1.-rock;}
 if(snow>.02){Lay S=lay(3.,w,9.,160.,fd);float t=snow*(1.-.92*smoothstep(.36,.55,slope+brk*.35));L=mixL(L,S,t);tSss=mix(tSss,vec3(.42,.64,.95),t);tSssA=mix(tSssA,.45,t);}
 // Dirt roads: two ruts with tread blocks pressed into the surface.
 float ad=abs(bio.b);
 if(ad<7.){float rd=1.-smoothstep(3.1,4.6,ad+(m3.r-.5)*2.6);Lay D=lay(1.,w,4.5,60.,fd);D.a*=vec3(1.02,.96,.9);
  if(dist<1500.){vec2 e=vec2(9./WORLD,0.);vec2 gr=vec2(texture(uBio,uv+e.xy).b-texture(uBio,uv-e.xy).b,texture(uBio,uv+e.yx).b-texture(uBio,uv-e.yx).b);gr=normalize(gr+1e-4);
   float r1=ad-1.25,pr=exp(-r1*r1*14.),al=dot(w,vec2(-gr.y,gr.x));float aa=1.-smoothstep(40.,110.,dist);
   float tr=sin((al+abs(r1)*.6)*20.9)*aa;D.n.xy+=gr*sign(bio.b)*r1*pr*9.;D.n.xy+=vec2(-gr.y,gr.x)*cos((al+abs(r1)*.6)*20.9)*pr*.75*aa;D.a*=1.-pr*(.34+.14*tr);D.o*=1.-pr*.3;}
  L=mixL(L,D,rd);tSssA*=1.-rd;}
 // Enemy compounds: packed dirt and concrete hardstands.
 for(int i=1;i<${PADS.length};i++){vec2 q=w-uPads[i].xy;if(dot(q,q)<250000.){float c=cos(uPadR[i]),s=sin(uPadR[i]);q=vec2(c*q.x-s*q.y,s*q.x+c*q.y);
  float g=1.-smoothstep(-30.,25.,box(q,vec2(0),uPads[i].zw*.62)+brk*90.);if(g>.001){Lay D=lay(1.,w,6.,80.,fd);D.a*=vec3(.95,.93,.9);L=mixL(L,D,g*.85);}
  if(i<${PADS.length - 1}){float d=min(min(box(q,vec2(0,0),vec2(9.,190.)),box(q,vec2(0,0),vec2(190.,9.))),min(box(q,vec2(-95.,-70.),vec2(48.,34.)),box(q,vec2(90.,80.),vec2(52.,40.))));float g2=1.-smoothstep(-.4,.4,d+(m3.a-.5)*2.);if(g2>.001){Lay P=lay(5.,w,9.,70.,fd);P.a*=1.7;L=mixL(L,P,g2);tSssA*=1.-g2;}}
  else{float d=min(abs(mod(q.x+60.,120.)-60.)-3.6,abs(mod(q.y+60.,120.)-60.)-3.6);d=max(d,max(abs(q.x),abs(q.y))-305.);float g2=1.-smoothstep(-.3,.3,d);if(g2>.001){Lay P=lay(5.,w,9.,70.,fd);L=mixL(L,P,g2);tSssA*=1.-g2;}}}}
 // Airfield.
 vec2 q=w-vec2(${AIRFIELD.x.toFixed(1)},${AIRFIELD.z.toFixed(1)});
 if(abs(q.x)<520.&&abs(q.y)<1650.){vec2 aq=vec2(q.x,abs(q.y));
  float rw=box(q,vec2(0),vec2(29.,1530.));float tx=min(box(q,vec2(-180.,0.),vec2(11.5,1500.)),min(box(aq,vec2(-90.,1488.),vec2(90.,11.5)),min(box(aq,vec2(-90.,740.),vec2(90.,11.5)),box(q,vec2(-90.,0.),vec2(90.,11.5)))));
  float ap=min(box(q,vec2(-305.,0.),vec2(115.,360.)),box(q,vec2(-215.,0.),vec2(40.,30.)));float pv=min(rw,min(tx,ap));float g=1.-smoothstep(-.25,.25,pv+(m3.a-.5)*.7);
  float edge=(1.-smoothstep(0.,9.,pv))*(1.-g);if(edge>.01){L.a=mix(L.a,L.a*vec3(1.25,1.1,.85),edge);}
  if(g>.001){Lay P=lay(5.,w,8.,63.,fd);float aa=max(fwidth(q.x),fwidth(q.y))*.7+.01;bool conc=ap<0.&&rw>0.;
   if(conc){P.a=P.a*2.1+vec3(.03);vec2 j=abs(fract(q/7.5)-.5)*7.5;float jl=ln(3.75-max(j.x,j.y),.035,aa);P.a*=1.-.5*jl*(1.-smoothstep(150.,600.,dist));P.a*=.82+.36*h21(floor(q/7.5));}
   else{P.a*=.62+.3*m2.r;float pt=step(.82,h21(floor(vec2(q.x/12.,q.y/70.))))*step(rw,0.);P.a*=1.-.25*pt;}
   float mk=0.,ye=0.;
   if(rw<0.){
    mk=max(mk,ln(q.x,.45,aa)*step(aq.y,1330.)*step(fract(q.y/50.),.6));mk=max(mk,ln(abs(q.x)-23.4,.45,aa)*step(aq.y,1500.));
    mk=max(mk,step(1440.,aq.y)*step(aq.y,1486.)*step(abs(q.x),21.6)*step(1.8,abs(q.x))*step(fract((abs(q.x)-1.8)/3.6),.5));
    mk=max(mk,step(abs(abs(q.x)-9.),3.)*step(abs(aq.y-1130.),24.));mk=max(mk,step(abs(abs(q.x)-10.),2.6)*step(abs(aq.y-980.),11.));mk=max(mk,step(abs(abs(q.x)-10.),1.6)*step(abs(aq.y-830.),11.));
    if(aq.y>1385.&&aq.y<1425.&&abs(q.x)<14.){vec2 gu=vec2(q.y>0.?q.x:-q.x,aq.y);gu=vec2(gu.x/28.+.5,(1425.-gu.y)/40.);gu.y=1.-gu.y;gu.y=1.-gu.y;mk=max(mk,textureGrad(uGlyph,vec2(gu.x*.5+(q.y>0.?0.:.5),gu.y),dFdx(w)/60.,dFdy(w)/60.).r);}
    // Rubber laid down by thousands of landings.
    float tz=exp(-pow((aq.y-1080.)/230.,2.));float st=texture(uNoise,vec2(q.x*.21,q.y*.0021)).r;float tk=exp(-pow((abs(q.x)-3.2)/3.4,2.));P.a*=1.-.8*tz*tk*smoothstep(.3,.7,st);P.r=mix(P.r,.42,tz*tk*.6);
    float s2=ln(abs(q.x+sin(q.y*.004)*2.)-2.1,.16,aa);P.a*=1.-.35*s2*step(.45,texture(uNoise,vec2(.3,q.y*.0013)).g);
   }else{
    ye=max(ye,ln(q.x+180.,.16,aa)*step(aq.y,1488.));ye=max(ye,ln(aq.y-1488.,.16,aa)*step(-180.,q.x)*step(q.x,0.));ye=max(ye,ln(aq.y-740.,.16,aa)*step(-180.,q.x)*step(q.x,0.));ye=max(ye,ln(q.y,.16,aa)*step(-300.,q.x)*step(q.x,0.));
    if(conc){ye=max(ye,ln(q.x+300.,.16,aa)*step(aq.y,340.));ye=max(ye,ln(mod(q.y+20.,40.)-20.,.13,aa)*step(-385.,q.x)*step(q.x,-300.));}
   }
   float wear=smoothstep(.2,.62,m3.a+m3.r*.4);P.a=mix(P.a,vec3(.62,.62,.6),mk*wear*.92);P.a=mix(P.a,vec3(.62,.36,.03),ye*.9);
   L=mixL(L,P,g);tSssA*=1.-g;}
 }
 tAlb=max(L.a,0.);tRo=clamp(L.r,.05,1.);tAo=nm.z*nm.z*mix(1.,L.o,.8);
 float str=mix(1.,.75,fd);vec3 tx=normalize(vec3(n.y,-n.x,0.)),tz=cross(tx,n);tN=normalize(n+(tx*L.n.x-tz*L.n.y*-1.)*str);
}
`;

export class Terrain {
  constructor(gen, lib, glyph) {
    const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) pos.push(i / G, 0, j / G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, d = c + 1; (i + j) & 1 ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.inst);
    this.geo = g; this.r0 = { value: 430 }; this.camH = { value: 0 }; this.low = { value: 0 };
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
    patch(mat, {
      key: 'terrain', sss: true,
      uniforms: { uHeight: U.uHeight, uNrmMap: { value: gen.nrm }, uBio: { value: gen.bio }, uGlyph: { value: glyph }, uAlb: { value: lib.alb }, uNrmA: { value: lib.nrm }, uR0: this.r0, uLow: this.low, uCamH: this.camH, uPads: { value: PADS.map(p => new THREE.Vector4(p[0], p[1], p[2], p[3])) }, uPadR: { value: PADS.map(p => p[4]) } },
      vpars: HEIGHT_GLSL + 'attribute vec4 aP;uniform float uR0,uCamH;uniform vec3 uCam;',
      vert: `{vec2 g=position.xz*${G}.;vec2 w=aP.xy+position.xz*aP.z;float rg=uR0*exp2(aP.w);float d=length(vec2(distance(w,uCam.xz),uCamH));float k=smoothstep(rg*.72,rg*.97,d);
        vec2 o=fract(g*.5)*2.;w-=o*k*aP.z/${G}.;transformed=vec3(w.x,terrainH(w),w.y);}`,
      pars: SURF + 'uniform float uClipWater;', color: 'if(uFogOn>.5&&vWPos.y<-1.)discard;surf();diffuseColor.rgb=tAlb;',
      rough: 'roughnessFactor=tRo;metalnessFactor=0.;', normal: 'normal=normalize((viewMatrix*vec4(tN,0.)).xyz);sssCol=tSss;sssAmt=tSssA;',
      ao: 'reflectedLight.indirectDiffuse*=tAo;reflectedLight.indirectSpecular*=tAo*.6;',
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    // Height bounds for culling.
    this.mm = []; const L0 = new Float32Array(LEAF * LEAF * 2), k = HN / LEAF, d = hmap.data;
    for (let j = 0; j < LEAF; j++) for (let i = 0; i < LEAF; i++) { let a = 1e9, b = -1e9; for (let y = -1; y <= k; y++) for (let x = -1; x <= k; x++) { const h = d[Math.min(HN - 1, Math.max(0, j * k + y)) * HN + Math.min(HN - 1, Math.max(0, i * k + x))]; if (h < a) a = h; if (h > b) b = h; } L0[(j * LEAF + i) * 2] = a; L0[(j * LEAF + i) * 2 + 1] = b; }
    this.mm.push(L0);
    for (let n = LEAF / 2, l = 1; n >= 1; n /= 2, l++) { const p = this.mm[l - 1], q = new Float32Array(n * n * 2); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 1e9, b = -1e9; for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const o = ((j * 2 + y) * n * 2 + i * 2 + x) * 2; a = Math.min(a, p[o]); b = Math.max(b, p[o + 1]); } q[(j * n + i) * 2] = a; q[(j * n + i) * 2 + 1] = b; } this.mm.push(q); }
    this.fr = new THREE.Frustum(); this.box = new THREE.Box3(); this.mt = new THREE.Matrix4();
  }
  select(cam, alt, bias = 1) {
    this.camH.value = alt * .75 * bias; this.fr.setFromProjectionMatrix(this.mt.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let n = 0; const list = [], out = this.inst.array, c = U.uCam.value, r0 = this.r0.value, ah = this.camH.value;
    const visit = (l, i, j) => {
      const N = LEAF >> l, s = WORLD / N, x = i * s - WORLD / 2, z = j * s - WORLD / 2, o = (j * N + i) * 2, lo = this.mm[l][o], hi = this.mm[l][o + 1];
      if (hi < -14) return;
      this.box.min.set(x, lo, z); this.box.max.set(x + s, hi, z + s); if (!this.fr.intersectsBox(this.box)) return;
      const dx = Math.max(x - c.x, 0, c.x - x - s), dz = Math.max(z - c.z, 0, c.z - z - s);
      if (l > 0 && Math.hypot(dx, dz, ah) < r0 * 2 ** (l - 1)) { for (let k = 0; k < 4; k++) visit(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1)); return; }
      if (n >= MAXP) return; list.push([dx * dx + dz * dz, x, z, s, l]); n++;
    };
    visit(LEVELS - 1, 0, 0); list.sort((a, b) => a[0] - b[0]); list.forEach((q, i) => out.set([q[1], q[2], q[3], q[4]], i * 4)); // nearest first, so hidden ground is rejected early
    this.geo.instanceCount = n; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, n * 4); this.inst.needsUpdate = true; return n;
  }
}
