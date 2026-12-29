// Physically based atmosphere rendered into an HDR lookup, used as the sky, the fog colour and (through PMREM) the image-based light.
import * as THREE from 'three';
import { Pass, rt, U, COMMON, NOISE, V3 } from './core.js';

const RE = 6360e3, RA = 6460e3, BR = [5.802e-6, 13.558e-6, 33.1e-6], BM = 4.4e-6, BO = [.65e-6, 1.881e-6, .085e-6];
export function sunTransmittance(alt, dir) {
  const y0 = RE + alt, b = y0 * dir.y, D = b * b - y0 * y0 + RA * RA, L = -b + Math.sqrt(D), n = 40, od = [0, 0, 0];
  const g = b * b - y0 * y0 + RE * RE; if (dir.y < 0 && g > 0) return [0, 0, 0];
  for (let i = 0; i < n; i++) { const t = (i + .5) / n * L, h = Math.sqrt(y0 * y0 + t * t + 2 * b * t) - RE, r = Math.exp(-h / 8000), m = Math.exp(-h / 1200), o = Math.max(0, 1 - Math.abs(h - 25000) / 15000); for (let c = 0; c < 3; c++) od[c] += (BR[c] * r + BM * 1.6 * m + BO[c] * o) * L / n; }
  return od.map(v => Math.exp(-v));
}
const SKY = /* glsl */`
uniform float uAlt;uniform vec3 uS,uE;
#define RE 6360e3
#define RA 6460e3
const vec3 BR=vec3(5.802,13.558,33.1)*1e-6,BO=vec3(.65,1.881,.085)*1e-6;const float BM=4.4e-6*1.6;
float ray(vec3 o,vec3 d,float R){float b=dot(o,d),c=dot(o,o)-R*R,D=b*b-c;if(D<0.)return -1.;D=sqrt(D);return -b-D>0.?-b-D:-b+D;}
vec3 dens(float h){return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.));}
vec3 ext(vec3 o){return BR*o.x+BM*o.y+BO*o.z;}
vec3 trans(vec3 p,vec3 d){float b=dot(p,d);if(b<0.&&b*b-dot(p,p)+RE*RE>0.)return vec3(0);float L=ray(p,d,RA);vec3 o=vec3(0);for(int i=0;i<10;i++){vec3 q=p+d*L*(float(i)+.5)/10.;o+=dens(length(q)-RE);}return exp(-ext(o*L/10.));}
void main(){float e=vUv.y*2.-1.;e=sign(e)*e*e*1.5707963;float a=(vUv.x-.5)*6.2831853;vec3 d=vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e));vec3 o=vec3(0,RE+max(uAlt,20.),0);
 float L=ray(o,d,RA);float g=dot(o,d);bool gr=g<0.&&g*g-dot(o,o)+RE*RE>0.;if(gr)L=-g-sqrt(g*g-dot(o,o)+RE*RE);
 float mu=dot(d,uS),pr=.0596831*(1.+mu*mu),gg=.78,pm=.0795775*(1.-gg*gg)/pow(1.+gg*gg-2.*gg*mu,1.5);
 vec3 T=vec3(1),S=vec3(0);float pt=0.;for(int i=0;i<30;i++){float x=(float(i)+1.)/30.;float t=x*x*L;float ds=t-pt;vec3 q=o+d*(pt+ds*.5);pt=t;vec3 dn=dens(max(0.,length(q)-RE));vec3 st=exp(-ext(dn)*ds);vec3 up=normalize(q);
  vec3 sT=trans(q,uS);float se=smoothstep(-.12,.35,dot(up,uS));vec3 ms=(BR*dn.x+BM*.9*dn.y)*.0795775*vec3(.42,.46,.52)*se;
  vec3 sc=(BR*dn.x*pr+BM*.9*dn.y*pm)*sT+ms;S+=T*sc*(1.-st)/max(ext(dn),1e-9);T*=st;}
 if(gr){vec3 q=normalize(o+d*L);S+=T*vec3(.05,.06,.055)*.3183*(trans(q*(RE+5.),uS)*max(0.,dot(q,uS))+.05);}
 gl_FragColor=vec4(S*uE,1.);}`;

export class Sky {
  constructor(r) {
    this.r = r; this.lut = rt(192, 160, { wrapS: THREE.RepeatWrapping }); U.uSkyLUT.value = this.lut.texture;
    this.pass = new Pass(SKY, { uAlt: { value: 100 }, uS: U.uSunDir, uE: { value: V3(10, 10, 10) } });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uEnv: { value: 0 } }, side: THREE.BackSide, depthWrite: false, depthTest: true,
      vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p.xyww;}',
      fragmentShader: 'varying vec3 vD;uniform float uEnv;\n' + NOISE + COMMON + `void main(){vec3 d=normalize(vD);vec3 c=skyCol(d);float mu=dot(d,uSunDir);
       if(uEnv<.5){float r=mix(.99996,.99992,uNight),disc=smoothstep(r-.000012,r+.000008,mu);float mr=sqrt(max(0.,(1.-mu)/(1.-r)));vec3 S=uSunCol*mix(900.,90.,uNight)*(1.-.45*mr);if(uNight>.5)S*=.55+.6*texture2D(uNoise,d.xz*6.).r;c+=disc*S*step(-.02,d.y);
        if(uNight>.5&&d.y>0.){vec3 q=d*190.;vec3 i=floor(q),f=fract(q)-.5;vec3 k=h33(i);float s=smoothstep(.16,.0,length(f-(k-.5)*.6))*step(.986,k.x);c+=s*vec3(.8,.9,1.2)*(.02+k.y*.07)*smoothstep(0.,.25,d.y);float mw=exp(-pow(dot(d,normalize(vec3(.5,.45,-.6)))*3.2,2.));c+=mw*vec3(.5,.55,.8)*.0035*texture2D(uNoise,d.xz*1.3).r;}}
       else c=min(c,vec3(60.));
       if(d.y>.01){vec2 u=d.xz/(d.y+.12);float ci=texture2D(uNoise,u*.12+uTime*.00004).r*texture2D(uNoise,u*vec2(.05,.4)+.3).g;ci=smoothstep(.27,.62,ci)*smoothstep(.01,.3,d.y);vec3 cl=uSunCol*(.10+.5*pow(max(mu,0.),12.))+skyCol(vec3(0.,1.,0.))*.6;c=mix(c,cl,ci*.38);
        if(uEnv>.5){float cv=cloudCov(uCam.xz+d.xz/max(d.y,.08)*2600.)*smoothstep(.03,.25,d.y);c=mix(c,uSunCol*.17+skyCol(vec3(0,1,0))*.7,cv*.8);}}
       else if(uEnv>.5)c=mix(c,vec3(.07,.075,.05)*.3183*uSunCol*max(uSunDir.y,.05)*1.6,smoothstep(.0,-.12,d.y)*.8);
       gl_FragColor=vec4(c,1.);}`,
    });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 10;
    this.envMat = this.mat.clone(); Object.assign(this.envMat.uniforms, U); this.envMat.uniforms.uEnv = { value: 1 }; this.envMat.depthTest = false;
    this.envScene = new THREE.Scene(); const em = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), this.envMat); em.frustumCulled = false; this.envScene.add(em);
    this.pm = new THREE.PMREMGenerator(r); this.env = null;
  }
  update(alt) { this.pass.u.uAlt.value = alt; this.pass.render(this.r, this.lut); }
  /** Bake the sky into an HDR environment that lights every surface. */
  bakeEnv(scene) { const f = U.uFogOn.value; const t = this.pm.fromScene(this.envScene, 0, .1, 100); if (this.env) this.env.dispose(); this.env = t; scene.environment = t.texture; U.uFogOn.value = f; }
}
