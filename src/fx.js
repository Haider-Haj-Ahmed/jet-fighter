// Particles (fire, smoke, dust, sparks, tracers), ground decals and pressed-in vehicle tracks.
import * as THREE from 'three';
import { U, COMMON, V3, rand, clamp, patch, canvasTex, normalFrom, rng } from './core.js';
import { groundH } from './gen.js';

const N = 5200;
export const SMOKE = 0, FIRE = 1, STREAK = 2, GLOW = 3, DUST = 4, RING = 5;
export class Particles {
  constructor(post) {
    this.n = 0; this.p = []; this.free = []; const g = this.g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = A('aP', 4); this.b = A('aC', 4); this.c = A('aM', 4); this.d = A('aV', 3);
    this.m = new THREE.ShaderMaterial({
      uniforms: { ...U, uDepth: post.cu.uDepth, uNF: post.cu.uNF, uRes: post.cu.uRes }, depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: COMMON + `attribute vec4 aP,aC,aM;attribute vec3 aV;varying vec2 vQ;varying vec4 vC,vM;varying vec3 vL,vA,vFg,vFt;varying float vZ;uniform vec2 uRes;
      void main(){vQ=position.xy;vC=aC;vM=aM;vec4 c=viewMatrix*vec4(aP.xyz,1.);float s=aP.w;vec2 q=position.xy;vZ=-c.z;
       if(aM.y>1.5&&aM.y<2.5){vec3 v=(viewMatrix*vec4(aV,0.)).xyz;float w=max(s,-c.z*1.1/uRes.y*1.4);vec3 d=v*.5;vec3 sd=normalize(cross(d,c.xyz)+1e-5)*w;c.xyz+=d*q.y+sd*q.x;}
       else if(aM.y>4.5){vec3 r=vec3(aP.xyz+vec3(q.x,0.,q.y)*s);c=viewMatrix*vec4(r,1.);}
       else{float a=aM.x;q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;c.xy+=q*s;}
       float sh=worldShadow(aP.xyz);vec3 V=normalize(aP.xyz-uCam);float mu=max(dot(V,uSunDir),0.);vL=uSunCol*sh*(.24+.55*pow(mu,5.));vA=skyCol(vec3(0,1,0))*.75+fogCol(V)*.35;vFt=fogT(uCam,aP.xyz);vFg=fogCol(V)*(1.-vFt);gl_Position=projectionMatrix*c;}`,
      fragmentShader: COMMON + `uniform sampler2D uDepth;uniform vec2 uNF,uRes;varying vec2 vQ;varying vec4 vC,vM;varying vec3 vL,vA,vFg,vFt;varying float vZ;
      vec3 heat(float t){return vec3(1.,.30,.055)*smoothstep(0.,.35,t)*1.+vec3(1.,.62,.18)*smoothstep(.25,.75,t)*3.+vec3(1.,.9,.65)*smoothstep(.65,1.,t)*7.;}
      void main(){float d=texture2D(uDepth,gl_FragCoord.xy/uRes).r;float z=uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));if(d>=1.)z=1e6;float ty=vM.y;float soft=clamp((z-vZ)/(ty>1.5&&ty<2.5?.6:clamp(length(vQ)*0.+2.5,.5,4.)),0.,1.);if(soft<=0.)discard;
       float r=length(vQ);vec3 c;float a;
       if(ty<1.5||(ty>3.5&&ty<4.5)){if(r>1.)discard;vec2 u=vQ*.17+vec2(vM.w*7.31,vM.w*3.77);float n=texture2D(uNoise,u+vec2(0.,-vM.z*.05)).r*.62+texture2D(uNoise,u*3.1).g*.38;float body=1.-r*r;float dn=clamp(body*1.5-(1.-n)*1.55+.12,0.,1.);a=dn*vC.a*soft;if(a<.002)discard;
        // Fake volume: normal from the billboard plus noise, sun wrap and light leaking through thin edges.
        vec3 nn=normalize(vec3(vQ+(n-.5)*1.2,sqrt(max(.05,1.-r*r))));vec3 L=normalize((viewMatrix*vec4(uSunDir,0.)).xyz);float ndl=dot(nn,L);vec3 lit=vL*(max(0.,ndl*.55+.45)*1.25+(1.-dn)*.5)+vA*(.55+.45*nn.y);c=vC.rgb*lit;
        if(ty>.5&&ty<1.5){float t=vC.r*(.45+n*.95)*(1.15-r*.55);c=heat(clamp(t,0.,1.))*mix(5.5,.42,uNight)+vec3(.05)*lit*(1.-t);a*=mix(.95,.55,clamp(t,0.,1.));c*=dn>0.?1.:0.;}
        c=c*vFt*a+vFg*a;gl_FragColor=vec4(c,a);return;}
       if(ty<2.5){float w=1.-abs(vQ.x);float l=smoothstep(-1.,.8,vQ.y)*smoothstep(1.,.86,vQ.y);c=vC.rgb*vC.a*w*l*soft*mix(1.,.05,uNight);gl_FragColor=vec4(c*vFt,0.);return;}
       if(ty<3.5){float g=exp(-r*r*5.)*(1.-smoothstep(.75,1.,r));g+=exp(-r*r*60.)*2.;gl_FragColor=vec4(vC.rgb*vC.a*g*soft*vFt*mix(1.,.05,uNight),0.);return;}
       float k=exp(-pow((r-.82)*14.,2.))*vC.a;c=(vL+vA)*vC.rgb;gl_FragColor=vec4(c*k,k*.7);}`,
    });
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(g, this.m); m.frustumCulled = false; this.scene.add(m); this.order = [];
  }
  add(type, pos, vel, o) {
    if (this.p.length >= N) { if (type !== FIRE) return; this.p.shift(); } this.p.push({ type, x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z, t: 0, life: o.life, s0: o.s0, s1: o.s1 ?? o.s0, r: o.r ?? 1, g: o.g ?? 1, b: o.b ?? 1, a: o.a ?? 1, drag: o.drag ?? 0, grav: o.grav ?? 0, rot: rand(6.28), spin: o.spin ?? rand(-.4, .4), seed: Math.random(), len: o.len ?? .04, fade: o.fade ?? .15, floor: o.floor, wind: o.wind ?? 0 });
  }
  update(dt, cam) {
    let w = 0; const P = this.p, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t >= p.life) continue; const k = Math.exp(-p.drag * dt); p.vx = p.vx * k + p.wind * 3 * dt; p.vy = p.vy * k - p.grav * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt; if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vy *= -.35; p.vx *= .6; p.vz *= .6; } p.d = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2; P[w++] = p; }
    P.length = w; P.sort((a, b) => b.d - a.d); const A = this.a.array, B = this.b.array, C = this.c.array, D = this.d.array;
    for (let i = 0; i < w; i++) { const p = P[i], t = p.t / p.life, f = Math.min(1, t / (p.fade + 1e-4)) * (1 - t) ** (p.type === STREAK || p.type === GLOW ? 1 : 1.25), j = i * 4; A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; A[j + 3] = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) ** 2.2); if (p.type === FIRE) { B[j] = 1 - t * .95; B[j + 1] = B[j + 2] = 0; B[j + 3] = p.a * Math.min(1, (1 - t) * 2.2); } else { B[j] = p.r; B[j + 1] = p.g; B[j + 2] = p.b; B[j + 3] = p.a * f; } C[j] = p.rot; C[j + 1] = p.type; C[j + 2] = p.t; C[j + 3] = p.seed; D[i * 3] = p.vx * p.len; D[i * 3 + 1] = p.vy * p.len; D[i * 3 + 2] = p.vz * p.len; }
    this.g.instanceCount = w; for (const [a, s] of [[this.a, 4], [this.b, 4], [this.c, 4], [this.d, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, w * s); a.needsUpdate = true; }
  }
}

const v = V3(), q = V3();
export class FX {
  constructor(scene, post) {
    this.ps = new Particles(post); this.scene = scene; this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffa050, 0, 900, 1.6); scene.add(l); return l; }); this.fires = []; this.trauma = 0;
    // Craters: normal map pushes the ground inward, the rim outward.
    const R = rng(3), hm = canvasTex(256, 256, (g, w) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, w); const gr = g.createRadialGradient(128, 128, 8, 128, 128, 100); gr.addColorStop(0, '#181818'); gr.addColorStop(.45, '#404040'); gr.addColorStop(.66, '#e8e8e8'); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); for (let i = 0; i < 700; i++) { g.globalAlpha = R() * .25; g.fillStyle = R() > .5 ? '#fff' : '#000'; const a = R() * 6.28, r = R() * 118; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 1 + R() * 6, 0, 7); g.fill(); } }, false);
    const cm = canvasTex(256, 256, (g, w) => { g.clearRect(0, 0, w, w); for (let i = 0; i < 420; i++) { const a = R() * 6.28, r = 20 + R() ** 1.6 * 100, l = 10 + R() * 40; g.globalAlpha = .28 * (1 - r / 128) + .02; g.strokeStyle = R() > .3 ? '#0a0806' : '#241a10'; g.lineWidth = 3 + R() * 9; g.beginPath(); g.moveTo(128 + Math.cos(a) * r * .4, 128 + Math.sin(a) * r * .4); g.lineTo(128 + Math.cos(a) * Math.min(122, r + l), 128 + Math.sin(a) * Math.min(122, r + l)); g.stroke(); } const gr = g.createRadialGradient(128, 128, 0, 128, 128, 126); gr.addColorStop(0, 'rgba(8,6,5,.95)'); gr.addColorStop(.5, 'rgba(14,10,8,.6)'); gr.addColorStop(1, 'rgba(14,10,8,0)'); g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    const dm = patch(new THREE.MeshStandardMaterial({ map: cm, normalMap: normalFrom(hm, 5), normalScale: new THREE.Vector2(1.4, 1.4), roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 }), { key: 'std' });
    this.cr = []; for (let i = 0; i < 48; i++) { const g = new THREE.PlaneGeometry(1, 1, 8, 8).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, dm); m.visible = false; m.receiveShadow = true; m.renderOrder = 1; scene.add(m); this.cr.push(m); } this.ci = 0;
    // Tracks: ribbons of quads with a tread-shaped normal map, laid behind moving vehicles.
    const th = canvasTex(128, 128, (g, w) => { g.fillStyle = '#707070'; g.fillRect(0, 0, w, w); g.fillStyle = '#1c1c1c'; g.fillRect(14, 0, 100, 128); g.fillStyle = '#d0d0d0'; for (let i = 0; i < 8; i++) { g.save(); g.translate(64, i * 16 + 8); for (const m of [1, -1]) { g.save(); g.scale(m, 1); g.rotate(.22); g.fillRect(4, -4, 42, 7); g.restore(); } g.restore(); } g.fillStyle = '#f0f0f0'; g.fillRect(3, 0, 9, 128); g.fillRect(116, 0, 9, 128); }, false);
    const tc = canvasTex(128, 128, (g, w) => { g.clearRect(0, 0, w, w); const gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(60,44,28,0)'); gr.addColorStop(.14, 'rgba(46,34,22,.72)'); gr.addColorStop(.5, 'rgba(38,28,18,.82)'); gr.addColorStop(.86, 'rgba(46,34,22,.72)'); gr.addColorStop(1, 'rgba(60,44,28,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(14,10,6,.55)'; for (let i = 0; i < 8; i++) for (const m of [1, -1]) { g.save(); g.translate(64, i * 16 + 8); g.scale(m, 1); g.rotate(.22); g.fillRect(4, -4, 40, 7); g.restore(); } });
    this.tn = 1800; this.ti = 0; const tg = new THREE.InstancedBufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], 3)); tg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); tg.setIndex([0, 1, 2, 0, 2, 3]);
    this.t0 = new THREE.InstancedBufferAttribute(new Float32Array(this.tn * 4), 4); this.t1 = new THREE.InstancedBufferAttribute(new Float32Array(this.tn * 4), 4); this.t2 = new THREE.InstancedBufferAttribute(new Float32Array(this.tn * 4), 4); tg.setAttribute('aA', this.t0); tg.setAttribute('aB', this.t1); tg.setAttribute('aH', this.t2); tg.instanceCount = 0; this.tg = tg;
    const tm = patch(new THREE.MeshStandardMaterial({ map: tc, normalMap: normalFrom(th, 6), normalScale: new THREE.Vector2(2.6, 2.6), roughness: .96, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -30 }), { key: 'track', vpars: 'attribute vec4 aA,aB,aH;', vert: '{vec2 a=mix(aA.xy,aA.zw,position.x),b=mix(aB.xy,aB.zw,position.x);vec2 p=mix(a,b,position.z);float h=mix(mix(aH.x,aH.y,position.x),mix(aH.z,aH.w,position.x),position.z);transformed=vec3(p.x,h+.03,p.y);}' });
    const t = new THREE.Mesh(tg, tm); t.frustumCulled = false; t.receiveShadow = true; t.renderOrder = 2; scene.add(t);
  }
  /** Lay one tread segment from (x0,z0) to (x1,z1). */
  track(x0, z0, x1, z1, w) { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, i = (this.ti++ % this.tn) * 4; x1 += dx / l * .06; z1 += dz / l * .06; const A = [x0 - nx, z0 - nz, x0 + nx, z0 + nz], B = [x1 - nx, z1 - nz, x1 + nx, z1 + nz]; this.t0.array.set(A, i); this.t1.array.set(B, i); this.t2.array.set([groundH(A[0], A[1]), groundH(A[2], A[3]), groundH(B[0], B[1]), groundH(B[2], B[3])], i); this.tg.instanceCount = Math.min(this.ti, this.tn); for (const a of [this.t0, this.t1, this.t2]) { a.addUpdateRange(i, 4); a.needsUpdate = true; } }
  crater(p, r) { if (p.y > groundH(p.x, p.z) + r) return; const m = this.cr[this.ci++ % 48], a = rand(6.28), g = m.geometry.attributes.position, c = Math.cos(a) * r, s = Math.sin(a) * r; for (let j = 0, i = 0; j <= 8; j++) for (let k = 0; k <= 8; k++, i++) { const u = k / 4 - 1, w = j / 4 - 1, x = p.x + u * c - w * s, z = p.z + u * s + w * c; g.setXYZ(i, x, groundH(x, z) + .05, z); } g.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); m.visible = true; }
  flash(p, i) { const l = this.lights.reduce((a, b) => a.intensity < b.intensity ? a : b); l.position.copy(p); l.position.y += 4; l.intensity = i * (U.uNight.value ? .12 : 1); }
  /** size ~ fireball radius in metres. */
  explode(p, size, o = {}) {
    const P = this.ps, S = size, water = p.y < 1.5 && groundH(p.x, p.z) < -1, gy = Math.max(0, groundH(p.x, p.z)), n = Math.round(10 + S * 1.2); this.flash(p, 900 * S * S);
    P.add(GLOW, p, V3(), { life: .22, s0: S * 5, s1: S * 7, r: 60, g: 34, b: 14, a: 1.4, fade: .01 });
    if (!water) for (let i = 0; i < n; i++) { v.randomDirection(); v.y = Math.abs(v.y) * 1.1; const sp = S * rand(.8, 3.2); P.add(FIRE, q.copy(p).addScaledVector(v, S * .25), v.clone().multiplyScalar(sp), { life: rand(.45, 1.15) * (.7 + S * .03), s0: S * .28, s1: S * rand(.55, 1), a: 1, drag: 2.4, grav: -S * .35, spin: rand(-1.5, 1.5) }); }
    for (let i = 0; i < n * .8; i++) { v.randomDirection(); v.y = Math.abs(v.y); const c = water ? .8 : rand(.05, .16); P.add(SMOKE, q.copy(p).addScaledVector(v, S * .4), v.clone().multiplyScalar(S * rand(.6, 1.9)), { life: rand(3, 7), s0: S * .4, s1: S * rand(1.2, 2.2), r: c, g: c * .97, b: c * .94, a: .8, drag: 1.5, grav: -rand(.6, 2.6), wind: 1 }); }
    if (p.y < gy + S * 1.5) { for (let i = 0; i < n; i++) { const a = rand(6.28), d = water ? .9 : .3; v.set(Math.cos(a), rand(.1, water ? 1.6 : .7), Math.sin(a)); P.add(DUST, q.copy(p), v.clone().multiplyScalar(S * rand(1.5, 4.5)), { life: rand(1.6, 4), s0: S * .3, s1: S * rand(.8, 1.6), r: d, g: d * .88 + (water ? .1 : 0), b: d * .72 + (water ? .22 : 0), a: .55, drag: 2.6, grav: water ? 6 : .3, wind: 1 }); } P.add(RING, q.set(p.x, gy + 1, p.z), V3(), { life: .45, s0: S * .5, s1: S * 9, a: .22, r: .8, g: .8, b: .8, fade: .01 }); if (!water && !o.noCrater) this.crater(p, S * 1.25); }
    if (!water) for (let i = 0; i < n * 1.4; i++) { v.randomDirection(); v.y = Math.abs(v.y) * 1.3; const sp = rand(14, 46) * (.6 + S * .05); P.add(STREAK, p, v.clone().multiplyScalar(sp), { life: rand(.6, 2.2), s0: .10 + S * .006, r: 26, g: 11, b: 3, a: 1, drag: .7, grav: 9.8, len: .05, floor: gy, fade: .01 }); }
    this.boom?.(p, S);
  }
  sparks(p, n, vel = 30) { for (let i = 0; i < n; i++) { v.randomDirection(); this.ps.add(STREAK, p, v.clone().multiplyScalar(rand(.3, 1) * vel), { life: rand(.15, .6), s0: .05, r: 24, g: 14, b: 5, len: .03, grav: 9.8, fade: .01 }); } }
  dirt(p) { for (let i = 0; i < 4; i++) { v.set(rand(-1, 1), rand(2, 5), rand(-1, 1)); this.ps.add(DUST, p, v.clone().multiplyScalar(2.2), { life: rand(.6, 1.5), s0: .5, s1: rand(1.6, 3.4), r: .34, g: .28, b: .2, a: .7, drag: 2, grav: 3 }); } }
  fire(p, size, time, follow) { const f = { p: p.clone(), size, t: time, e: 0, follow }; this.fires.push(f); return f; }
  trail(p, o) { this.ps.add(SMOKE, p, V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)), { life: 4.5, s0: .5, s1: 4.2, r: .85, g: .85, b: .87, a: .6, drag: .5, fade: .02, wind: .5, ...o }); }
  update(dt, cam) {
    for (const l of this.lights) l.intensity *= Math.exp(-dt * 7);
    for (const f of this.fires) { f.t -= dt; if (f.follow) f.p.copy(f.follow()); const near = f.p.distanceToSquared(cam.position); if (near > 14000 ** 2) continue; f.e += dt * (near > 5000 ** 2 ? 5 : 13); while (f.e > 1) { f.e--; const S = f.size; if (Math.random() < .55) this.ps.add(FIRE, q.copy(f.p).add(v.set(rand(-S, S) * .4, rand(0, S * .3), rand(-S, S) * .4)), V3(0, rand(2, 5), 0), { life: rand(.4, .9), s0: S * .35, s1: S * .75, a: .9, grav: -3 }); if (Math.random() < .62) { const c = rand(.025, .07); this.ps.add(SMOKE, q.copy(f.p).add(v.set(0, S * .8, 0)), V3(rand(-.8, .8), rand(5, 9), rand(-.8, .8)), { life: rand(7, 12), s0: S * .5, s1: S * rand(3, 5), r: c, g: c, b: c, a: .75, drag: .12, wind: 1.1 }); } } }
    this.fires = this.fires.filter(f => f.t > 0); this.ps.update(dt, cam);
  }
}
