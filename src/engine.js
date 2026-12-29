// Renderer, sun, sky, terrain and ocean: everything that exists before gameplay.
import * as THREE from 'three';
import { U, V3, canvasTex, clamp, TOUCH } from './core.js';
import { generate, makeMaterials, groundH } from './gen.js';
import { Terrain } from './terrain.js';
import { Sky, sunTransmittance } from './sky.js';
import { Water } from './water.js';
import { Post } from './post.js';

export const QUALITY = {
  low: { scale: .55, msaa: 0, ao: false, cloudDiv: 4, cloudSteps: 22, cloudLight: 2, shafts: 6, mbs: 5, blur: true, refl: 0, sh0: 1024, sh1: 1024, trees: 1500, near: 150, lod: 300, env: 1 },
  medium: { scale: .68, msaa: 0, ao: true, cloudDiv: 4, cloudSteps: 30, cloudLight: 3, shafts: 8, mbs: 7, blur: true, refl: .35, sh0: 1024, sh1: 1024, trees: 2000, near: 210, lod: 370, env: 1 },
  high: { scale: .85, msaa: 2, ao: true, cloudDiv: 3, cloudSteps: 38, cloudLight: 4, shafts: 10, mbs: 9, blur: true, refl: .5, sh0: 2048, sh1: 1536, trees: 3200, near: 320, lod: 460, env: 1 },
  ultra: { scale: 1, msaa: 4, ao: true, cloudDiv: 2, cloudSteps: 52, cloudLight: 5, shafts: 14, mbs: 12, blur: true, refl: .6, sh0: 2048, sh1: 2048, trees: 4200, near: 400, lod: 560, env: 1 },
};
export const TIMES = {
  day: { az: 2.35, el: 42, E: 12, haze: 1.0, cover: .42 }, sunset: { az: 2.75, el: 6.5, E: 12, haze: 1.5, cover: .46 },
  overcast: { az: 2.2, el: 34, E: 11, haze: 2.6, cover: .80 }, night: { az: 2.2, el: 38, E: .055, haze: .8, cover: .30 },
};
export class Engine {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.setPixelRatio(1);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(58, 1, 2, 70000); this.cam.layers.enable(1);
    this.scene.environmentIntensity = 1.3; this.focus = V3(); this.fr = 0; this.time = 'day';
  }
  async build(progress) {
    const r = this.r, tick = async (p, m) => { progress?.(p, m); await new Promise(f => setTimeout(f, 20)); };
    await tick(.08, 'Raising mountains'); this.gen = generate(r);
    await tick(.35, 'Mixing rock, snow and sand'); this.lib = makeMaterials(r, 512);
    await tick(.5, 'Scattering sunlight'); this.sky = new Sky(r);
    const glyph = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '700 118px Arial Narrow, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [t, x] of [['36', 64], ['18', 192]]) { g.save(); g.translate(x, 68); g.scale(.86, 1.08); g.fillText(t, 0, 0); g.restore(); } }, false);
    this.terrain = new Terrain(this.gen, this.lib, glyph); this.water = new Water(this.lib); this.water.cam.layers.enable(1); this.scene.add(this.terrain.mesh, this.water.mesh, this.sky.dome);
    this.sun = [0, 1].map(i => { const l = new THREE.DirectionalLight(0xffffff, 1); l.castShadow = true; l.shadow.camera.near = 1; l.shadow.camera.far = i ? 5000 : 2600; l.shadow.bias = i ? -.0004 : -.00007; if (i) { l.shadow.camera.layers.enable(2); } else l.shadow.camera.layers.set(1); l.shadow.normalBias = i ? .35 : .025; l.shadow.radius = i ? 1.6 : 2.6; this.scene.add(l, l.target); return l; });
    this.post = new Post(r, this.lib); this.hideInReflection = [this.water.mesh];
  }
  setQuality(name, w = innerWidth, h = innerHeight, scaleMul = 1) {
    const q = this.q = { ...QUALITY[name] }; this.qName = name; this.mul = scaleMul; const px = Math.min(devicePixelRatio || 1, TOUCH ? 2.2 : 1.5), s = q.scale * scaleMul; this.r.setSize(Math.round(w * px * s), Math.round(h * px * s), false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.post.setup(w * px * s, h * px * s, q);
    this.sun.forEach((l, i) => { const n = i ? q.sh1 : q.sh0; if (l.shadow.mapSize.x !== n) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); l.shadow.map = null; } });
    this.terrain.r0.value = q.lod; this.terrain.low.value = name === 'low' || name === 'medium' ? 1 : 0; this.water.enabled = q.refl > 0; if (q.refl) this.water.rt.setSize(Math.round(w * px * s * q.refl), Math.round(h * px * s * q.refl));
  }
  setTime(name) {
    const t = TIMES[name]; this.time = name; const e = t.el * Math.PI / 180; U.uSunDir.value.set(Math.cos(t.az) * Math.cos(e), Math.sin(e), Math.sin(t.az) * Math.cos(e)).normalize();
    U.uHaze.value = t.haze; U.uCover.value = t.cover; U.uNight.value = name === 'night' ? 1 : 0; const tr = sunTransmittance(200, U.uSunDir.value), tint = name === 'night' ? [.62, .82, 1.15] : [1, 1, 1];
    U.uSunCol.value.set(tr[0] * t.E * tint[0], tr[1] * t.E * tint[1], tr[2] * t.E * tint[2]); if (name === 'overcast') U.uSunCol.value.multiplyScalar(.55); this.sky.pass.u.uE.value.set(t.E * tint[0], t.E * tint[1], t.E * tint[2]);
    this.gen.bakeShadow(U.uSunDir.value); this.sky.update(200); this.sky.bakeEnv(this.scene); this.post.grade(name); this.dirtyShadow = true;
  }
  /** Fit both shadow cascades around the focus point, snapped to texels so edges do not crawl. */
  shadows(near, farPos, farR) {
    const d = U.uSunDir.value, right = V3().crossVectors(V3(0, 1, 0), d).normalize(), up = V3().crossVectors(d, right);
    this.sun.forEach((l, i) => { const R = i ? farR : 17, c = (i ? farPos : near), tx = R * 2 / l.shadow.mapSize.x, a = Math.round(c.dot(right) / tx) * tx, b = Math.round(c.dot(up) / tx) * tx, k = c.dot(d); const p = V3().addScaledVector(right, a).addScaledVector(up, b).addScaledVector(d, k); l.target.position.copy(p); l.position.copy(p).addScaledVector(d, i ? 2500 : 60); l.target.updateMatrixWorld(); l.updateMatrixWorld(); const s = l.shadow.camera; if (s.right !== R) { s.left = s.bottom = -R; s.right = s.top = R; s.updateProjectionMatrix(); } l.color.setRGB(U.uSunCol.value.x, U.uSunCol.value.y, U.uSunCol.value.z); l.intensity = i ? 0 : 1; });
  }
  /** Is there water in view close enough for its mirror image to matter? */
  waterNear(cam) { const f = cam.getWorldDirection(V3()), a = Math.atan2(f.z, f.x); for (const d of [60, 250, 700, 1500, 3000, 5500, 9000, 14000]) for (let i = -2; i <= 2; i++) { const b = a + i * .3; if (groundH(cam.position.x + Math.cos(b) * d, cam.position.z + Math.sin(b) * d) < 0) return true; } this.water.on.value = 0; return false; }
  render(dt, opt) {
    const cam = this.cam, r = this.r; U.uTime.value += dt; U.uWind.value.x += dt * 9; U.uWind.value.y += dt * 4; r.info.reset();
    cam.updateMatrixWorld(); U.uCam.value.copy(cam.position); this.sky.update(cam.position.y);
    const alt = Math.max(0, cam.position.y - Math.max(0, groundH(cam.position.x, cam.position.z)));
    if (this.waterNear(cam)) this.water.reflect(r, this.scene, cam, this.hideInReflection, c => this.terrain.select(c, alt, 1.6));
    this.sun[1].shadow.autoUpdate = false; if (this.fr++ % 2 === 0) this.sun[1].shadow.needsUpdate = true; // the wide cascade refreshes every other frame
    this.patches = this.terrain.select(cam, alt); this.post.render(this.scene, cam, opt);
  }
}
