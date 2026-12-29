// Frame pipeline: HDR scene -> ambient occlusion -> volumetric clouds and light shafts -> particles -> motion blur -> bloom and beams -> colour grade -> FXAA.
import * as THREE from 'three';
import { Pass, rt, U, COMMON, clamp } from './core.js';

const DEPTH = /* glsl */`uniform sampler2D uDepth;uniform mat4 uIVP;uniform vec2 uNF;
float linZ(float d){float n=uNF.x,f=uNF.y;return n*f/(f-d*(f-n));}
vec3 wpos(vec2 uv,float d){vec4 p=uIVP*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
export const GRADES = {
  day: { exp: .42, lift: [.0, .003, .010], gain: [1.05, 1.0, .945], gamma: .97, sat: 1.15, shadow: [-.026, .002, .030], high: [.036, .014, -.026] },
  sunset: { exp: .66, lift: [.002, .001, .008], gain: [1.07, .985, .90], gamma: .95, sat: 1.15, shadow: [-.012, .005, .016], high: [.050, .014, -.040] },
  overcast: { exp: .42, lift: [.0, .003, .006], gain: [.99, 1.0, 1.02], gamma: 1.0, sat: .92, shadow: [-.010, .003, .014], high: [.008, .006, .0] },
  night: { exp: 20.0, lift: [.0, .002, .008], gain: [.90, .98, 1.12], gamma: .92, sat: .82, shadow: [-.01, .002, .02], high: [.03, .018, -.01] },
};
export class Post {
  constructor(r, lib) {
    this.r = r; this.q = {}; this.prevVP = new THREE.Matrix4(); this.VP = new THREE.Matrix4(); this.IVP = new THREE.Matrix4(); this.frame = 0; this.hist = 0; this.haveHist = false;
    const cam = this.cu = { uDepth: { value: null }, uIVP: { value: this.IVP }, uNF: { value: new THREE.Vector2(2, 70000) }, uPVP: { value: this.prevVP }, uFrame: { value: 0 }, uRes: { value: new THREE.Vector2() } };
    this.ao = new Pass(DEPTH + /* glsl */`uniform vec2 uRes;uniform vec2 uTan;uniform float uFrame;
    vec3 vp(vec2 u){float z=linZ(texture(uDepth,u).r);return vec3((u*2.-1.)*uTan*z,z);}
    void main(){vec3 p=vp(vUv);if(p.z>1600.){gl_FragColor=vec4(1.,p.z,0.,1.);return;}
     vec2 px=1./uRes;vec3 a=vp(vUv+vec2(px.x,0))-p,b=p-vp(vUv-vec2(px.x,0)),c=vp(vUv+vec2(0,px.y))-p,e=p-vp(vUv-vec2(0,px.y));vec3 dx=abs(a.z)<abs(b.z)?a:b,dy=abs(c.z)<abs(e.z)?c:e;vec3 n=normalize(cross(dy,dx));if(n.z>0.)n=-n;
     float R=clamp(p.z*.045,.9,14.);vec2 rs=min(R/(p.z*uTan),vec2(.16))*vec2(1.);float ph=ign(gl_FragCoord.xy)*3.14159,j=fract(ign(gl_FragCoord.xy+7.)+.5);float o=0.;
     for(int i=0;i<8;i++){float t=ph+float(i)*2.39996;float k=(float(i)+j)/8.;vec2 q=vUv+vec2(cos(t),sin(t))*rs*k;vec3 s=vp(q)-p;float l=length(s);float h=max(0.,dot(n,s)/l-.12);o+=h*(1.-smoothstep(R*.4,R*1.4,l));}
     float v=clamp(1.-o/8.*2.6,0.,1.);gl_FragColor=vec4(mix(v,1.,smoothstep(900.,1600.,p.z)),p.z,0.,1.);}`, { ...cam, uTan: { value: new THREE.Vector2() } });
    this.aoB = new Pass(`uniform sampler2D uT;uniform vec2 uRes;void main(){vec2 c=texture(uT,vUv).rg;float s=0.,w=0.;for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++){vec2 v=texture(uT,vUv+(vec2(x,y)-.5)/uRes).rg;float k=exp(-abs(v.g-c.g)/(c.g*.02+.05));s+=v.r*k;w+=k;}gl_FragColor=vec4(s/max(w,1e-3),c.g,0,1);}`, { uT: { value: null }, uRes: { value: new THREE.Vector2() } });
    this.cl = new Pass('layout(location=0) out vec4 oC;layout(location=1) out vec4 oS;\n' + COMMON + DEPTH + /* glsl */`
    uniform sampler3D uC3;uniform sampler2D uH0,uH1,uScene;uniform mat4 uPVP;uniform float uFrame,uHist;uniform vec2 uRes;
    float dens(vec3 p,float lod){float hf=(p.y-CBASE)/(CTOP-CBASE);if(hf<=0.||hf>=1.)return 0.;float cv=cloudCov(p.xz);if(cv<.02)return 0.;
     float top=mix(.28,1.,cv);float pf=smoothstep(0.,.09,hf)*smoothstep(top,top*.55,hf);vec3 q=vec3(p.x+uWind.x,p.y,p.z+uWind.y);vec4 n=texture(uC3,q/3400.);
     float d=clamp((n.r*.65+n.g*.35)*1.25,0.,1.)*pf;d=clamp((d-(1.-cv)*.62)/(.38+cv*.62),0.,1.);if(d<=0.)return 0.;
     if(lod<1.){vec4 m=texture(uC3,q/760.+vec3(0.,uTime*.0012,0.));float er=mix(m.b,1.-m.b,clamp(1.-hf*3.,0.,1.));d=clamp(d-er*.34*(1.-d),0.,1.);}return d*cv;}
    float hg(float m,float g){return .0795775*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5);}
    void main(){float dz=texture(uDepth,vUv).r;bool sky=dz>=1.;vec3 ro=uCam;vec3 far=wpos(vUv,.99);vec3 rd=normalize(far-ro);float D=sky?1e6:length(wpos(vUv,dz)-ro);if(D<90.)D=1e6;
     float j=fract(ign(gl_FragCoord.xy)+uFrame*.61803);vec3 C=vec3(0);float T=1.,tm=0.,tw=0.;
     float t0=0.,t1=0.;if(abs(rd.y)<1e-4)rd.y=1e-4;float a=(CBASE-ro.y)/rd.y,b=(CTOP-ro.y)/rd.y;t0=max(0.,min(a,b));t1=min(max(a,b),min(D,42000.));
     float mu=dot(rd,uSunDir);float phs=mix(hg(mu,.72),hg(mu,-.18),.42)+.035;vec3 up=skyCol(vec3(0.,1.,0.)),hz=skyCol(normalize(vec3(rd.x,.12,rd.z)));vec3 amb=mix(hz,up,.45)*1.05;
     if(t1>t0){float len=min(t1-t0,17000.);float N=float(STEPS);float t=t0;float e=0.;
      for(int i=0;i<STEPS;i++){float f0=float(i)/N,f1=float(i+1)/N;float s0=mix(f0,f0*f0,.45)*len,s1=mix(f1,f1*f1,.45)*len;float ds=s1-s0;vec3 p=ro+rd*(t0+s0+ds*j);float d=dens(p,(t0+s0)>16000.?1.:0.);
       if(d>.003){float od=0.;float ls=70.;for(int k=0;k<LSTEPS;k++){od+=dens(p+uSunDir*ls,1.)*ls*1.15;ls*=2.1;}
        float sg=.026*d;float hf=clamp((p.y-CBASE)/(CTOP-CBASE),0.,1.);float tl=exp(-od*.026),tl2=exp(-od*.0055)*.42;vec3 L=uSunCol*(max(tl,tl2)*phs*3.2)*(1.-exp(-d*14.)*.55)+amb*(.30+.62*hf);
        float st=exp(-sg*ds);C+=T*(1.-st)*L;tm+=T*(1.-st)*(t0+s0);tw+=T*(1.-st);T*=st;if(T<.02){T=0.;break;}}}
      if(tw>0.){float dist=tm/tw;vec3 q=ro+rd*dist;vec3 F=fogT(ro,q);C=C*F+fogCol(rd)*(1.-F)*(1.-T);float fo=smoothstep(26000.,42000.,dist);C*=1.-fo;T=mix(T,1.,fo);}}
     // Volumetric light: how much of the haze along this ray is actually sunlit (mountain and cloud shadows carve the shafts).
     float vis=0.,vw=0.;float L=min(D,16000.);for(int i=0;i<SHAFT;i++){float x=(float(i)+j)/float(SHAFT);float t=x*x*L;vec3 p=ro+rd*t;if(p.y>CTOP)break;float w=(x+.03)*exp(-max(p.y,0.)/1300.);vis+=worldShadow(p)*w;vw+=w;}
     float sf=vw>0.?vis/vw:1.;
     vec4 c=vec4(C,T);vec2 s=vec2(sf,tw>0.?tm/tw:1.);
     // Reproject last frame to hide the noise.
     float hd=tw>0.?tm/tw:min(D,20000.);vec4 pp=uPVP*vec4(ro+rd*hd,1.);vec2 pu=pp.xy/pp.w*.5+.5;
     if(uHist>.5&&pp.w>0.&&all(lessThan(abs(pu-.5),vec2(.499)))){vec4 h=texture(uH0,pu);vec2 hs=texture(uH1,pu).rg;float k=.86*(1.-smoothstep(.15,.6,abs(h.a-T)));c=mix(c,h,k);s.x=mix(s.x,hs.x,.88);}
     oC=c;oS=vec4(s,sky?1e6:D,1.);}`, { ...U, ...cam, uC3: { value: lib.cloud }, uH0: { value: null }, uH1: { value: null }, uHist: { value: 0 } }, { mrt: true, defines: { STEPS: 40, LSTEPS: 4, SHAFT: 10 } });
    this.comp = new Pass(COMMON + DEPTH + /* glsl */`uniform sampler2D uScene,uAO,uCl,uSh;uniform float uAOn;uniform vec2 uCRes;
    void main(){vec4 s=texture(uScene,vUv);float d=texture(uDepth,vUv).r;vec3 c=s.rgb;bool sky=d>=1.;vec3 p=wpos(vUv,min(d,.99999));vec3 rd=normalize(p-uCam);float D=sky?1e6:length(p-uCam);
     vec4 cl=vec4(0,0,0,1);vec2 sh=vec2(1.);
     {vec2 q=vUv*uCRes-.5,b=floor(q),f=q-b;float W=0.;vec4 a=vec4(0);vec2 h=vec2(0);for(int i=0;i<4;i++){vec2 o=vec2(i&1,i>>1);vec2 u=(b+o+.5)/uCRes;vec4 e=textureLod(uSh,u,0.);float w=mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y);w*=1./(.02+min(1.,abs(e.b-D)/(min(D,e.b)+1.)))+1e-4;a+=textureLod(uCl,u,0.)*w;h+=e.rg*w;W+=w;}cl=a/W;sh=h/W;}
     if(!sky){if(uAOn>.5){float ao=texture(uAO,vUv).r;float lum=dot(c,vec3(.3,.6,.1))/(dot(uSunCol,vec3(.3))+1e-4);c*=mix(ao,1.,clamp(lum*.6,0.,.35));}
      vec3 F=fogT(uCam,p);float mu=max(dot(rd,uSunDir),0.);float k=mix(.42,.15,mu*mu*mu);c=c*F+fogCol(rd)*(1.-F)*mix(k,1.,sh.x);}
     else c*=mix(1.,mix(.72,1.,sh.x),exp(-max(rd.y,0.)*7.));
     if(D>90.)c=c*cl.a+cl.rgb;
     gl_FragColor=vec4(min(c,vec3(2.e3)),s.a);}`, { ...U, ...cam, uScene: { value: null }, uAO: { value: null }, uCl: { value: null }, uSh: { value: null }, uAOn: { value: 1 }, uCRes: { value: new THREE.Vector2() } });
    this.mb = new Pass(DEPTH + /* glsl */`uniform sampler2D uT;uniform mat4 uPVP;uniform float uAmt;uniform vec2 uRes;
    void main(){vec4 c=texture(uT,vUv);float d=texture(uDepth,vUv).r;vec4 q=uPVP*vec4(wpos(vUv,min(d,.99999)),1.);vec2 v=(vUv-(q.xy/q.w*.5+.5))*uAmt;float l=length(v*uRes);v*=min(1.,uRes.y*.045/max(l,1e-3));
     if(c.a<.5||q.w<=0.||l<.6){gl_FragColor=c;return;}float j=ign(gl_FragCoord.xy)-.5;vec3 s=c.rgb;float w=1.;for(int i=0;i<MBS;i++){vec2 u=vUv+v*((float(i)+.5+j)/float(MBS)-.5);vec4 e=texture(uT,u);float k=step(.5,e.a);s+=min(e.rgb,vec3(60.))*k;w+=k;}gl_FragColor=vec4(s/w,c.a);}`, { ...cam, uT: { value: null }, uAmt: { value: .6 } }, { defines: { MBS: 9 } });
    const bu = { uT: { value: null }, uPx: { value: new THREE.Vector2() }, uEx: { value: 1 } };
    this.pre = new Pass(`uniform sampler2D uT;uniform vec2 uPx;uniform float uEx;vec3 k(vec2 o){vec3 c=min(texture(uT,vUv+o*uPx).rgb*uEx,vec3(40.));float l=max(c.r,max(c.g,c.b));return c*max(0.,l-1.1)/max(l,1e-3)/(1.+l*.05);}void main(){gl_FragColor=vec4((k(vec2(-1,-1))+k(vec2(1,-1))+k(vec2(-1,1))+k(vec2(1,1)))*.25,1.);}`, bu);
    this.dn = new Pass(`uniform sampler2D uT;uniform vec2 uPx;void main(){vec3 c=texture(uT,vUv).rgb*.25;for(int i=0;i<4;i++){vec2 o=vec2((i&1)*2-1,(i>>1)*2-1);c+=texture(uT,vUv+o*uPx).rgb*.125;c+=texture(uT,vUv+(i<2?vec2(float(i*2-1)*2.,0):vec2(0,float(i*2-5)*2.))*uPx).rgb*.0625;}gl_FragColor=vec4(c,1.);}`, { uT: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.up = new Pass(`uniform sampler2D uT;uniform vec2 uPx;void main(){vec3 c=vec3(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture(uT,vUv+vec2(x,y)*uPx).rgb*float((2-abs(x))*(2-abs(y)));gl_FragColor=vec4(c/16.*.85,1.);}`, { uT: { value: null }, uPx: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending });
    this.ray = new Pass(`uniform sampler2D uT;uniform vec2 uSun;uniform float uAmt;float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
     void main(){vec3 c=vec3(0);if(uAmt>.001){vec2 v=(uSun-vUv)*.92/24.;vec2 u=vUv+v*ign(gl_FragCoord.xy);float w=1.;for(int i=0;i<24;i++){c+=min(texture(uT,u).rgb,vec3(6.))*w;w*=.95;u+=v;}c*=uAmt/24.;}
     vec3 s=vec3(0);for(int i=-7;i<=7;i++){float k=float(i);s+=max(texture(uT,vUv+vec2(k*.012,0.)).rgb-.8,0.)*exp(-k*k*.045);}c+=s*vec3(.35,.55,1.)*.018;gl_FragColor=vec4(c,1.);}`, { uT: { value: null }, uSun: { value: new THREE.Vector2() }, uAmt: { value: 0 } });
    this.fin = new Pass(/* glsl */`uniform sampler2D uT,uB,uR;uniform float uExp,uSat,uGam,uTime,uG,uHurt,uCA,uNV;uniform vec3 uLift,uGain,uSh,uHi;uniform vec2 uRes;
    vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;v=a/b;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
    float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    void main(){vec2 c=vUv-.5;float r2=dot(c,c);vec2 ca=c*r2*uCA;vec3 x=vec3(texture(uT,vUv+ca).r,texture(uT,vUv).g,texture(uT,vUv-ca).b);
     x*=uExp;x+=texture(uB,vUv).rgb*.085+texture(uR,vUv).rgb;
     x*=1.-r2*.38;x=aces(x*1.35);
     // Colour grade: lift / gamma / gain, split toning, saturation.
     x=pow(max(x*uGain+uLift*(1.-x),0.),vec3(uGam/2.2));float l=dot(x,vec3(.2126,.7152,.0722));x+=uSh*(1.-smoothstep(0.,.5,l))+uHi*smoothstep(.45,1.,l);x=mix(vec3(l),x,uSat*(1.-uG*.9));x=mix(x,x*x*(3.-2.*x),.22);
     x*=1.-smoothstep(.55-uG*.55,1.05-uG*.75,length(c*vec2(1.2,1.))*1.35)*uG;x=mix(x,vec3(.45,.02,.0),uHurt*smoothstep(.12,.55,r2)*1.1);
     x+=(h(gl_FragCoord.xy+fract(uTime)*311.)-.5)*.018;gl_FragColor=vec4(x,dot(x,vec3(.299,.587,.114)));}`, { uT: { value: null }, uB: { value: null }, uR: { value: null }, uRes: { value: new THREE.Vector2() }, uTime: U.uTime, uExp: { value: .4 }, uSat: { value: 1 }, uGam: { value: 1 }, uG: { value: 0 }, uHurt: { value: 0 }, uCA: { value: .012 }, uNV: { value: 0 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uSh: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() } });
    this.fxaa = new Pass(`uniform sampler2D uT;uniform vec2 uRes;void main(){vec2 p=1./uRes;vec4 m=texture(uT,vUv);float a=texture(uT,vUv+vec2(-1,-1)*p).a,b=texture(uT,vUv+vec2(1,-1)*p).a,c=texture(uT,vUv+vec2(-1,1)*p).a,d=texture(uT,vUv+vec2(1,1)*p).a;
     float lo=min(m.a,min(min(a,b),min(c,d))),hi=max(m.a,max(max(a,b),max(c,d)));vec2 v=vec2(-((a+b)-(c+d)),(a+c)-(b+d));v=vec2(-((c+d)-(a+b)),((a+c)-(b+d)));float r=max((a+b+c+d)*.03125,.0078);v=clamp(v/(min(abs(v.x),abs(v.y))+r),-8.,8.)*p;
     vec3 A=.5*(texture(uT,vUv+v*(1./3.-.5)).rgb+texture(uT,vUv+v*(2./3.-.5)).rgb);vec3 B=A*.5+.25*(texture(uT,vUv-v*.5).rgb+texture(uT,vUv+v*.5).rgb);float l=dot(B,vec3(.299,.587,.114));vec3 o=(l<lo||l>hi)?A:B;
     vec3 bl=(texture(uT,vUv+vec2(p.x,0)).rgb+texture(uT,vUv-vec2(p.x,0)).rgb+texture(uT,vUv+vec2(0,p.y)).rgb+texture(uT,vUv-vec2(0,p.y)).rgb)*.25;o+=(m.rgb-bl)*.55;gl_FragColor=vec4(o,1.);}`, { uT: { value: null }, uRes: { value: new THREE.Vector2() } });
    this.sunUV = new THREE.Vector3(); this.grade('day');
  }
  grade(n) { const g = GRADES[n], u = this.fin.u; this.g = g; u.uExp.value = g.exp; u.uSat.value = g.sat; u.uGam.value = g.gamma; u.uLift.value.fromArray(g.lift); u.uGain.value.fromArray(g.gain); u.uSh.value.fromArray(g.shadow); u.uHi.value.fromArray(g.high); this.haveHist = false; }
  setup(w, h, q) {
    for (const t of this.all || []) t.dispose(); this.q = q; const S = this.all = [], mk = (...a) => { const t = rt(...a); S.push(t); return t; };
    w = Math.max(320, w | 0); h = Math.max(180, h | 0); this.w = w; this.h = h;
    this.scene = mk(w, h, { depthBuffer: true, samples: q.msaa }); this.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.scene.depthTexture.minFilter = this.scene.depthTexture.magFilter = THREE.NearestFilter;
    const aw = w >> 1, ah = h >> 1; this.a0 = mk(aw, ah); this.a1 = mk(aw, ah);
    const cw = Math.round(w / q.cloudDiv), ch = Math.round(h / q.cloudDiv); this.c = [0, 1].map(() => mk(cw, ch, { count: 2 }));
    this.cp = mk(w, h); this.mbT = mk(w, h, { depthBuffer: true }); this.ldr = mk(w, h, { type: THREE.UnsignedByteType });
    this.bl = []; let bw = w >> 1, bh = h >> 1; for (let i = 0; i < 6; i++) { bw >>= 1; bh >>= 1; if (bw < 4 || bh < 4) break; this.bl.push(mk(bw, bh)); }
    this.rayT = mk(w >> 2, h >> 2);
    this.cu.uDepth.value = this.scene.depthTexture; this.cu.uRes.value.set(w, h); this.haveHist = false;
    const d = this.cl.m.defines; d.STEPS = q.cloudSteps; d.LSTEPS = q.cloudLight; d.SHAFT = q.shafts; this.cl.m.needsUpdate = true; this.mb.m.defines.MBS = q.mbs; this.mb.m.needsUpdate = true;
  }
  /** particles(target) draws the particle scene; overlay(target) draws the cockpit. */
  render(scene, cam, { particles, overlay, blur }) {
    const r = this.r, q = this.q, cu = this.cu; this.frame++;
    this.VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.IVP.copy(this.VP).invert(); cu.uNF.value.set(cam.near, cam.far); cu.uFrame.value = this.frame % 1024;
    if (!this.haveHist) this.prevVP.copy(this.VP);
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam); this.info = { calls: r.info.render.calls, tris: r.info.render.triangles };
    if (q.ao) { const tn = Math.tan(cam.fov * Math.PI / 360); this.ao.u.uTan.value.set(tn * cam.aspect, tn); this.ao.u.uRes = cu.uRes; this.ao.render(r, this.a0); this.aoB.u.uT.value = this.a0.texture; this.aoB.u.uRes.value.set(this.a0.width, this.a0.height); this.aoB.render(r, this.a1); }
    const A = this.c[this.hist], B = this.c[1 - this.hist]; this.hist = 1 - this.hist; this.cl.u.uH0.value = A.textures[0]; this.cl.u.uH1.value = A.textures[1]; this.cl.u.uHist.value = this.haveHist ? 1 : 0; this.cl.render(r, B);
    const c = this.comp.u; c.uScene.value = this.scene.texture; c.uAO.value = this.a1.texture; c.uAOn.value = q.ao ? 1 : 0; c.uCl.value = B.textures[0]; c.uSh.value = B.textures[1]; c.uCRes.value.set(B.width, B.height); this.comp.render(r, this.cp);
    particles?.(this.cp);
    this.mb.u.uT.value = this.cp.texture; this.mb.u.uAmt.value = q.blur ? blur : 0; this.mb.render(r, this.mbT);
    overlay?.(this.mbT);
    const b = this.bl; this.pre.u.uT.value = this.mbT.texture; this.pre.u.uEx.value = this.g.exp; this.pre.u.uPx.value.set(1 / this.w, 1 / this.h); this.pre.render(r, b[0]);
    for (let i = 1; i < b.length; i++) { this.dn.u.uT.value = b[i - 1].texture; this.dn.u.uPx.value.set(1 / b[i - 1].width, 1 / b[i - 1].height); this.dn.render(r, b[i]); }
    const s = this.sunUV.copy(U.uSunDir.value).multiplyScalar(1000).add(cam.position).project(cam), fr = U.uSunDir.value.dot(cam.getWorldDirection(new THREE.Vector3())); const am = fr > 0 ? clamp((fr - .3) * 2.2) * clamp(1.7 - Math.max(Math.abs(s.x), Math.abs(s.y))) : 0;
    this.ray.u.uT.value = b[0].texture; this.ray.u.uSun.value.set(s.x * .5 + .5, s.y * .5 + .5); this.ray.u.uAmt.value = am * .25; this.ray.render(r, this.rayT);
    r.autoClear = false; for (let i = b.length - 1; i > 0; i--) { this.up.u.uT.value = b[i].texture; this.up.u.uPx.value.set(1 / b[i].width, 1 / b[i].height); this.up.render(r, b[i - 1]); }
    r.autoClear = true;
    const f = this.fin.u; f.uT.value = this.mbT.texture; f.uB.value = b[0].texture; f.uR.value = this.rayT.texture; f.uRes.value.set(this.w, this.h); this.fin.render(r, this.ldr);
    this.fxaa.u.uT.value = this.ldr.texture; this.fxaa.u.uRes.value.set(this.w, this.h); this.fxaa.render(r, null);
    this.prevVP.copy(this.VP); this.haveHist = true;
  }
}
