// F-35A built from lofted sections. Model space: -z forward, +y up, metres. Station s runs nose (0) to tail (15.7).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stdOwn, std, canvasTex, normalFrom, rng, U, V3, damp, clamp } from './core.js';

const Z = s => s - 7.85, TW = 11.6, TL = 16.4;
export const GEAR_H = 2.32;

function geo(pos, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; }
function planarUV(g, f) { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const [u, v] = f(p.getX(i), p.getY(i), p.getZ(i)); uv[i * 2] = u; uv[i * 2 + 1] = v; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }
function flipG(g) { const i = g.index.array; for (let a = 0; a < i.length; a += 3) { const t = i[a]; i[a] = i[a + 1]; i[a + 1] = t; } g.computeVertexNormals(); return g; }
/** Flip a piece if its faces point the wrong way. out(p) returns the outward direction at a point. */
function orient(g, out) { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) { const o = out(p.getX(i), p.getY(i), p.getZ(i)); s += o[0] * n.getX(i) + o[1] * n.getY(i) + o[2] * n.getZ(i); } return s < 0 ? flipG(g) : g; }
const mid = gs => { const c = [0, 0, 0]; let n = 0; for (const g of gs) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { c[0] += p.getX(i); c[1] += p.getY(i); c[2] += p.getZ(i); n++; } } return c.map(v => v / n); };
const outward = g => { const c = mid([g]); return orient(g, (x, y) => [x - c[0], y - c[1], 0]); };
const topUV = g => planarUV(g, (x, y, z) => [x / TW + .5, 1 - (z + 7.85) / TL]);
/** Surface through a list of equal-length rings. */
export function loft(rings, closed = true, flip = false) {
  const n = rings[0].length, pos = rings.flat(2), idx = [], m = closed ? n : n - 1;
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < m; i++) { const a = r * n + i, b = r * n + (i + 1) % n, c = a + n, d = b + n; flip ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); }
  return geo(pos, idx);
}
export const merge = list => mergeGeometries(list.map(g => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k); if (!h.attributes.uv) topUV(h); return h; }));
export function at(g, x, y, z, rx = 0, ry = 0, rz = 0) { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; }

function interp(st, s) { let i = 0; while (i < st.length - 2 && s > st[i + 1][0]) i++; const a = st[i], b = st[i + 1], p = st[Math.max(0, i - 1)], q = st[Math.min(st.length - 1, i + 2)], t = clamp((s - a[0]) / (b[0] - a[0])); return a.map((_, k) => { const m0 = (b[k] - p[k]) / (b[0] - p[0] || 1) * (b[0] - a[0]), m1 = (q[k] - a[k]) / (q[0] - a[0] || 1) * (b[0] - a[0]), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1; }); }

/** A thin lifting surface: root and tip are [spanwise, LE station, TE station]. map() places (span, thickness, station) in space. */
function surface(root, tip, thick, map, ch0 = 0, ch1 = 1, nS = 5) {
  const C = 12, top = [], bot = [], af = c => Math.pow(Math.max(0, c), .55) * (1 - c) * 2.05 * (1 - .35 * c) + .012 * (1 - c * .4);
  for (let j = 0; j <= nS; j++) { const t = j / nS, a = [], b = []; for (let i = 0; i <= C; i++) { const q = i / C, c = ch0 + (ch1 - ch0) * (ch0 === 0 ? q * q * (1.6 - .6 * q) : q); const sp = root[0] + (tip[0] - root[0]) * t, le = root[1] + (tip[1] - root[1]) * t, te = root[2] + (tip[2] - root[2]) * t, ch = te - le; const h = af(c) * thick * ch * (t > .985 ? .25 : 1); a.push(map(sp, h, le + ch * c)); b.push(map(sp, -h, le + ch * c)); } top.push(a); bot.push(b); }
  const edge = (r1, r2, f) => loft([r1, r2], false, f); // closes tip, root and chordwise ends
  const g = [loft(top, false, false), loft(bot, false, true), edge(top[nS], bot[nS], false), edge(top[0], bot[0], true), loft([top.map(r => r[C]), bot.map(r => r[C])], false, true)];
  if (ch0 > 0) g.push(loft([top.map(r => r[0]), bot.map(r => r[0])], false, false));
  const a = map(root[0], 0, root[1]), b = map(root[0], 1, root[1]), up = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], c = mid(g);
  return g.map((q, i) => i === 0 ? orient(q, () => up) : i === 1 ? orient(q, () => up.map(v => -v)) : orient(q, (x, y, z) => { const m = mid([q]); return [m[0] - c[0], m[1] - c[1], m[2] - c[2]]; }));
}

const COL = { base: '#72777b', dark: '#5d6266', seam: '#868b8f', edge: '#676c70' };
function paint(kind, tailNo) {
  const S = 2048;
  return canvasTex(S, S, (g, w, h) => {
    const X = x => (x / TW + .5) * w, Y = s => s / TL * h, R = rng(7), H = kind === 'h', Ro = kind === 'r';
    g.fillStyle = H ? '#808080' : Ro ? '#8c8c8c' : COL.base; g.fillRect(0, 0, w, h);
    if (!H) { // mottled weathering and streaks along the airflow
      for (let i = 0; i < 2600; i++) { const x = R() * w, y = R() * h, r = 8 + R() * 60; g.globalAlpha = .025; g.fillStyle = R() > .5 ? '#fff' : '#000'; g.beginPath(); g.ellipse(x, y, r * .5, r * 1.6, 0, 0, 7); g.fill(); }
      for (let i = 0; i < 1100; i++) { g.globalAlpha = .05 + R() * .05; g.strokeStyle = R() > .35 ? '#1c1e20' : '#a5a9ac'; g.lineWidth = 1 + R() * 2; const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - .5) * 5, y + 20 + R() * 130); g.stroke(); }
      g.globalAlpha = 1;
    }
    const line = (pts, tape = 0) => { for (const m of [1, -1]) { const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p[0] * m), Y(p[1])) : g.moveTo(X(p[0] * m), Y(p[1]))); }; if (tape) { path(); g.lineWidth = tape; g.strokeStyle = H ? '#969696' : Ro ? '#a8a8a8' : COL.seam; g.stroke(); } path(); g.lineWidth = H ? 3 : 1.7; g.strokeStyle = H ? '#1c1c1c' : Ro ? '#c0c0c0' : 'rgba(24,26,28,.75)'; g.stroke(); } };
    const saw = (x0, x1, s, n, a) => { const p = []; for (let i = 0; i <= n * 2; i++) p.push([x0 + (x1 - x0) * i / (n * 2), s + (i & 1 ? a : 0)]); return p; };
    // Fuselage joints: radar-absorbent tape with sawtooth edges.
    line(saw(0, .5, 1.25, 2, .12), 9); line(saw(0, .8, 2.55, 3, .16), 9); line([[.42, 2.7], [.62, 4.4], [.95, 6.2], [1.0, 8.6], [.95, 11.2]], 7); line(saw(0, 1.8, 6.35, 4, .28), 12); line(saw(0, 1.9, 8.55, 4, .24), 12); line(saw(0, 1.9, 10.6, 4, .24), 12); line(saw(0, 1.5, 12.3, 3, .22), 11); line(saw(0, .9, 13.7, 3, .2), 10);
    line([[.3, 6.9], [.3, 8.2], [.75, 8.2], [.75, 6.9], [.3, 6.9]], 4); line([[.35, 9.1], [.35, 10.2], [.8, 10.2], [.8, 9.1], [.35, 9.1]], 4); line([[1.35, 7.1], [1.35, 8.3], [1.75, 8.3], [1.75, 7.1], [1.35, 7.1]], 4);
    // Wing: spar, ribs, flap line and edge treatment.
    line([[1.8, 7.15], [5.35, 9.35]], 14); line([[1.8, 10.75], [5.3, 10.55]], 9); line([[1.8, 8.9], [5.3, 9.95]], 5); line([[2.7, 7.4], [2.7, 11.6]], 6); line([[3.7, 8.0], [3.7, 11.4]], 6); line([[4.55, 8.6], [4.55, 11.2]], 6);
    line([[1.5, 12.95], [3.4, 14.5]], 10); line([[2.2, 13.4], [2.2, 15.4]], 4);
    if (!H) { g.fillStyle = Ro ? '#9d9d9d' : COL.dark; for (const m of [1, -1]) { const q = (...p) => { g.beginPath(); p.forEach((v, i) => i ? g.lineTo(X(v[0] * m), Y(v[1])) : g.moveTo(X(v[0] * m), Y(v[1]))); g.fill(); }; g.globalAlpha = .55; q([1.7, 6.3], [5.35, 8.86], [5.35, 9.1], [1.7, 6.72]); q([1.7, 11.75], [5.35, 10.85], [5.35, 11.1], [1.7, 12.05]); g.globalAlpha = 1; } }
    // Fasteners
    g.fillStyle = H ? '#5a5a5a' : 'rgba(30,32,34,.32)'; for (const m of [1, -1]) for (let s = 6.6; s < 12; s += .16) for (const x of [1.06, 1.88]) { g.beginPath(); g.arc(X(x * m), Y(s), 1.6, 0, 7); g.fill(); }
    if (kind === 'c') {
      g.fillStyle = '#3b3f43'; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(.32), Y(.75)); g.lineTo(X(0), Y(.95)); g.lineTo(X(-.32), Y(.75)); g.fill();
      const star = (x, s, r) => { g.save(); g.translate(X(x), Y(s)); g.globalAlpha = .72; g.fillStyle = '#3f4448'; g.fillRect(-r * 1.9, -r * .32, r * 3.8, r * .64); g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.fillStyle = '#82888c'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? r * .37 : r * .95; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); g.restore(); };
      star(-3.7, 9.55, 62); star(3.7, 9.55, 62);
      g.fillStyle = '#3f4448'; g.globalAlpha = .8; g.font = '700 74px Arial Narrow, Arial'; g.textAlign = 'center';
      // Vertical tail art lives in the unused corners beside the nose.
      for (const m of [1, -1]) { g.save(); g.translate(X(3.9 * m), Y(3.1)); g.scale(-1, 1); g.font = '700 150px Arial Narrow, Arial'; g.fillText('HL', 0, 0); g.font = '700 52px Arial Narrow, Arial'; g.fillText('AF 21-' + tailNo, 0, 62); g.restore(); } g.globalAlpha = 1;
      g.font = '600 24px Arial'; g.fillStyle = '#8f3a30'; g.fillText('RESCUE ▸', X(.95), Y(3.6)); g.fillText('◂ RESCUE', X(-.95), Y(3.6)); g.fillStyle = '#44494d'; g.fillText('NO STEP', X(2.6), Y(11.45)); g.fillText('NO STEP', X(-2.6), Y(11.45));
    }
  }, kind === 'c');
}

const FUSE = [ // s, half width, chine y, top, bottom, top fullness, bottom fullness
  [0, .015, -.12, .012, .012, 1, 1], [.35, .21, -.115, .14, .14, 1, 1], [.9, .46, -.10, .30, .30, 1, 1], [1.8, .75, -.07, .48, .49, 1, 1.05], [2.8, .94, -.03, .61, .62, 1, 1.1], [3.9, 1.06, .0, .72, .72, 1, 1.25], [5, 1.14, .04, .80, .78, 1.05, 1.5], [6.2, 1.66, .08, .84, .92, 1.3, 2.6], [7.4, 1.86, .10, .86, 1.02, 1.5, 3.2], [9, 1.90, .11, .84, 1.05, 1.5, 3.2], [10.6, 1.84, .11, .78, 1.0, 1.4, 2.8], [12, 1.60, .10, .72, .86, 1.3, 2.2], [13.2, 1.18, .08, .66, .74, 1.1, 1.5], [14.1, .80, .05, .66, .66, 1, 1], [14.5, .70, .05, .63, .63, 1, 1]];
function fuselage() {
  const M = 22, top = [], bot = [];
  for (let k = 0; k <= 54; k++) { const s = 14.5 * Math.pow(k / 54, 1.25), [, w, yc, t, b, nt, nb] = interp(FUSE, s), a = [], c = []; const round = clamp((s - 12.6) / 1.7);
    for (let i = 0; i <= M; i++) { const u = Math.sin((i / M - .5) * Math.PI); const q = Math.abs(u), ell = Math.sqrt(Math.max(0, 1 - q * q)); const pt = Math.pow(1 - Math.pow(q, 1.75 * nt), .82), pb = Math.pow(1 - Math.pow(q, 1.75 * nb), .82); a.push([u * w, yc + t * (pt + (ell - pt) * round), Z(s)]); c.push([u * w, yc - b * (pb + (ell - pb) * round), Z(s)]); }
    top.push(a); bot.push(c); }
  return [orient(loft(top, false), () => [0, 1, 0]), orient(loft(bot, false), () => [0, -1, 0])];
}
function intake(m) { // diverterless intake cowl
  const ring = (s, cx, cy, hw, hh, sw = 0) => { const p = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), e = .55; const x = Math.sign(c) * Math.pow(Math.abs(c), e) * hw, y = Math.sign(n) * Math.pow(Math.abs(n), e) * hh; p.push([m * (cx + x + (y < 0 ? y * .28 : 0)), cy + y, Z(s + sw * (y / hh * .5 + .5) * .55 + sw * (x / hw * .5 + .5) * .35)]); } return p; };
  return { out: outward(loft([ring(4.62, 1.27, -.16, .43, .56, 1), ring(4.75, 1.29, -.16, .47, .60, 1), ring(5.5, 1.31, -.17, .50, .66, .8), ring(6.6, 1.29, -.16, .54, .72, .3), ring(8.2, 1.2, -.12, .55, .72, 0)])), lip: flipG(outward(loft([ring(4.62, 1.27, -.16, .43, .56, 1), ring(4.95, 1.26, -.16, .39, .51, 1), ring(6.4, 1.05, -.12, .33, .42, .3)]))) };
}

let M = null;
function mats() {
  if (M) return M;
  const map = paint('c', '5021'), ht = paint('h'), nm = normalFrom(ht, 1.6), ro = paint('r');
  const skin = { map, normalMap: nm, normalScale: new THREE.Vector2(.55, .55), roughnessMap: ro, roughness: .82, metalness: .22, envMapIntensity: 1.1 };
  M = {
    skin: o => (o ? stdOwn : std)(skin), dark: o => (o ? stdOwn : std)({ color: 0x0b0c0d, roughness: .8, metalness: .2 }), metal: o => (o ? stdOwn : std)({ color: 0x6a655e, roughness: .38, metalness: .9 }),
    white: o => (o ? stdOwn : std)({ color: 0xb9bcbd, roughness: .5, metalness: .1 }), tire: o => (o ? stdOwn : std)({ color: 0x141414, roughness: .92 }),
    bay: o => (o ? stdOwn : std)({ color: 0xa8aca9, roughness: .6, metalness: .1, side: THREE.DoubleSide }),
    glass: () => { const g = stdOwn({ color: 0x18120a, roughness: .04, metalness: .35, transparent: true, opacity: .80, envMapIntensity: 1.7 }, { key: 'glass', own: false }); g.blending = THREE.CustomBlending; g.blendSrc = THREE.SrcAlphaFactor; g.blendDst = THREE.OneMinusSrcAlphaFactor; g.blendSrcAlpha = THREE.ZeroFactor; g.blendDstAlpha = THREE.OneFactor; return g; },
  };
  return M;
}

/** Missiles and bombs. */
export function ordnance(kind) {
  const m = mats(), g = new THREE.Group(); const body = (r, l, col, nose) => { const a = [new THREE.CylinderGeometry(r, r, l, 16).rotateX(Math.PI / 2), at(new THREE.SphereGeometry(r, 16, 8, 0, 7, 0, Math.PI / 2).scale(1, nose, 1), 0, 0, -l / 2, -Math.PI / 2)]; return new THREE.Mesh(merge(a), std({ color: col, roughness: .45, metalness: .25 }, { key: 'std' })); };
  const fins = (n, z, span, ch, r) => { const f = []; for (let i = 0; i < n; i++) { const q = surface([r * .8, z, z + ch], [r + span, z + ch * .45, z + ch], .05, (sp, h, s) => [sp, h, s]); q.forEach(x => { x.rotateZ(Math.PI / 4 + i * Math.PI * 2 / n); f.push(x); }); } return new THREE.Mesh(merge(f), std({ color: 0x55595c, roughness: .5, metalness: .4 }, { key: 'std' })); };
  if (kind === 'aam') { g.add(body(.09, 3.3, 0xb4b7b8, 4), fins(4, -.2, .19, .5, .09), fins(4, 1.25, .17, .36, .09)); }
  else if (kind === 'agm') { g.add(body(.12, 2.6, 0x3e4636, 1.1), fins(4, -.1, .2, .8, .12), fins(4, .95, .18, .3, .12)); }
  else if (kind === 'gbu') { g.add(body(.17, 1.8, 0x49503d, 2.4), fins(4, .75, .26, .5, .15), fins(4, -1.15, .13, .2, .1)); }
  else { g.add(body(.13, 4.2, 0xc9ccc8, 3.2), fins(4, 1.5, .26, .5, .13), fins(4, .1, .2, .7, .13)); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); return g;
}

export class Jet {
  constructor(own = true, enemy = false) {
    const m = mats(), root = this.root = new THREE.Group(), O = own; const k = {}; for (const n of ['skin', 'dark', 'metal', 'white', 'tire', 'bay']) k[n] = m[n](O);
    if (enemy) { k.skin.color.set(0x7d8ea0); k.skin.roughness = .8; }
    const mesh = (gs, mt, par = root) => { const x = new THREE.Mesh(merge(gs), mt); x.castShadow = x.receiveShadow = true; par.add(x); return x; };
    const inL = intake(-1), inR = intake(1);
    const body = [...fuselage(), inL.out, inR.out];
    for (const q of [1, -1]) {
      const map = (sp, h, s) => [sp * q, .06 + h - (sp - 1.6) * .012, Z(s)];
      body.push(...surface([1.5, 6.15, 12.05], [5.35, 8.86, 11.1], .052, map, 0, .78));               // wing box
      body.push(...surface([4.62, 8.35, 11.28], [5.35, 8.86, 11.1], .05, map, .775, 1, 2));            // fixed tip trailing edge
      body.push(...surface([1.0, 4.95, 7.6], [1.82, 5.9, 7.6], .05, (sp, h, s) => [sp * q, .16 + h * .9, Z(s)])); // forward chine
      // Tail boom that carries the stabilator and fin.
      const bm = []; for (const [s, w, h, y] of [[10.8, .42, .52, .02], [12, .40, .46, .03], [13.4, .30, .34, .05], [14.6, .19, .20, .06], [15.1, .06, .08, .06]]) { const p = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28318, c = Math.cos(a), n = Math.sin(a); p.push([q * (1.34 + Math.sign(c) * Math.abs(c) ** .7 * w), y + Math.sign(n) * Math.abs(n) ** .7 * h, Z(s)]); } bm.push(p); } body.push(outward(loft(bm)));
    }
    // Belly gun pod fairing line and sensor window.
    this.body = mesh(body, k.skin);
    mesh([inL.lip, inR.lip, new THREE.CylinderGeometry(.5, .5, .05, 24).rotateX(Math.PI / 2).translate(0, .05, Z(14.0))], k.dark);
    // Electro-optical targeting window under the nose.
    { const f = [[-.17, -.40, 1.55], [.17, -.40, 1.55], [.24, -.50, 2.2], [-.24, -.50, 2.2], [0, -.62, 1.85]]; const p = f.map(v => [v[0], v[1], Z(v[2])]).flat(); const e = new THREE.Mesh(geo(p, [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]).toNonIndexed(), (O ? stdOwn : std)({ color: 0x2a1c0c, roughness: .08, metalness: .8, side: THREE.DoubleSide })); e.geometry.computeVertexNormals(); root.add(e); }

    const pivot = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); root.add(g); return g; };
    this.flap = []; this.stab = []; this.rud = []; const rel = (gs, p) => gs.map(g => g.translate(-p.x, -p.y, -p.z));
    const skinAt = (gs, p) => { const u = gs.map(g => topUV(g)); rel(u, p.position); const x = new THREE.Mesh(merge(u), k.skin); x.castShadow = x.receiveShadow = true; p.add(x); };
    for (const q of [1, -1]) {
      const fl = pivot(3.1 * q, .06, Z(10.93)); skinAt((q > 0 ? surface([1.88, 6.42, 11.98], [4.6, 8.33, 11.29], .05, (sp, h, s) => [sp * q, .06 + h - (sp - 1.6) * .012, Z(s)], .79, 1) : surface([1.88, 6.42, 11.98], [4.6, 8.33, 11.29], .05, (sp, h, s) => [sp * q, .06 + h - (sp - 1.6) * .012, Z(s)], .79, 1)), fl); fl.rotation.order = 'YXZ'; fl.userData.sweep = -.13 * q; this.flap.push(fl);
      const st = pivot(1.55 * q, .06, Z(14.0)); let g = surface([1.55, 12.55, 15.45], [3.45, 14.15, 15.75], .038, (sp, h, s) => [sp * q, .06 + h, Z(s)]); skinAt(g, st); this.stab.push(st);
      // Canted fin: span direction leans 20 degrees outboard. UVs point at the tail art in the texture corners.
      const ca = .36, dir = [Math.sin(ca), Math.cos(ca)], fm = (sp, h, s) => [q * (1.38 + sp * dir[0] + h * dir[1]), .30 + sp * dir[1] - h * dir[0], Z(s)], uv = g => planarUV(g, (x, y, z) => [(q * (2.5 + (z + 7.85 - 10.4) * .92)) / TW + .5, 1 - (4.1 - (y - .3) * 1.05) / TL]);
      let fin = surface([0, 10.55, 13.9], [2.62, 12.75, 14.35], .04, fm, 0, .72); fin.forEach(uv); mesh(fin, k.skin);
      const ax0 = fm(0, 0, 10.55 + 3.35 * .73), ax1 = fm(2.62, 0, 12.75 + 1.6 * .73), rp = pivot(...ax0); let rg = surface([.05, 10.59, 13.9], [2.5, 12.65, 14.33], .037, fm, .73, 1); rg.forEach(uv); rel(rg, rp.position); const rm = new THREE.Mesh(merge(rg), k.skin); rm.castShadow = true; rp.add(rm); rp.userData.ax = V3(ax1[0] - ax0[0], ax1[1] - ax0[1], ax1[2] - ax0[2]).normalize(); this.rud.push(rp);
    }
    // Nozzle: overlapping serrated petals that open with the afterburner.
    this.petals = []; const noz = this.noz = pivot(0, .05, Z(14.35)); for (let i = 0; i < 15; i++) { const h = new THREE.Group(); h.rotation.z = i / 15 * Math.PI * 2; const p = new THREE.Group(); p.position.set(0, .62, 0); const w = .15; const pg = geo([-w, 0, 0, w, 0, 0, -w * .82, -.02, .72, w * .82, -.02, .72, 0, -.03, .98, -w, -.05, 0, w, -.05, 0, -w * .82, -.06, .72, w * .82, -.06, .72, 0, -.05, .98], [0, 2, 1, 1, 2, 3, 2, 4, 3, 5, 6, 7, 6, 8, 7, 7, 8, 9, 0, 5, 2, 5, 7, 2, 1, 3, 6, 6, 3, 8]); const x = new THREE.Mesh(merge([pg]), k.metal); x.castShadow = true; p.add(x); h.add(p); noz.add(h); this.petals.push(p); }
    mesh([new THREE.CylinderGeometry(.6, .56, .7, 30, 1, true).rotateX(Math.PI / 2).translate(0, .05, Z(14.1))], (O ? stdOwn : std)({ color: 0x15130f, roughness: .7, metalness: .6, side: THREE.DoubleSide }));
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(.52, 24), new THREE.ShaderMaterial({ uniforms: { uP: { value: 0 }, uT: U.uTime, uNight: U.uNight }, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float uP,uT,uNight;void main(){float r=length(v);float ring=.82+.18*cos(r*19.);vec3 c=mix(vec3(1.,.22,.04),vec3(1.,.62,.32),uP)*(.25+uP*uP*34.)*mix(1.,.05,uNight)*ring*(1.-r*.4)*(.92+.08*sin(uT*90.));gl_FragColor=vec4(c,0.);}' })); this.glow.position.set(0, .05, Z(14.12)); root.add(this.glow);
    // Afterburner plume with shock diamonds, drawn as nested additive shells.
    this.flameU = { uP: { value: 0 }, uTime: U.uTime, uNight: U.uNight }; const fl = new THREE.ShaderMaterial({ uniforms: this.flameU, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vP;varying float vF;uniform float uP;void main(){vP=position;vec3 p=position;p.z*=.45+uP*.75;vec4 m=modelViewMatrix*vec4(p,1.);vec3 n=normalize(normalMatrix*normal);vF=abs(dot(n,normalize(m.xyz)));gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec3 vP;varying float vF;uniform float uP,uTime,uNight;float h(float x){return fract(sin(x*127.1)*43758.5);}void main(){float t=vP.z/6.5;float n=.9+.1*sin(uTime*70.+vP.z*9.)+.06*sin(uTime*133.+vP.z*23.);float d=pow(.5+.5*cos(t*46.),3.)*exp(-t*3.);float a=pow(vF,1.6)*exp(-t*3.3)*(1.-smoothstep(.8,1.,t));vec3 c=mix(vec3(1.,.34,.1),vec3(.42,.36,1.),smoothstep(.05,.6,t));c=c*a*(1.8+d*7.)*n*uP*uP*mix(7.,.42,uNight);gl_FragColor=vec4(c,0.);}' });
    this.flame = new THREE.Group(); for (const [r0, r1] of [[.50, .30], [.34, .16], [.2, .05]]) this.flame.add(new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 6.5, 24, 12, true).rotateX(Math.PI / 2).translate(0, 0, 3.25), fl)); this.flame.position.set(0, .05, Z(14.6)); this.flame.renderOrder = 20; root.add(this.flame);

    // Cockpit canopy, frame, seat and pilot.
    const can = [], prof = [[2.72, .02, .02], [3.0, .28, .22], [3.45, .43, .46], [4.0, .50, .64], [4.6, .52, .70], [5.2, .49, .64], [5.7, .40, .50], [6.15, .26, .32], [6.5, .05, .12]]; for (let i = 0; i <= 26; i++) { const s = 2.72 + (6.5 - 2.72) * i / 26, [, w, h] = interp(prof, s), [, , yc, t] = interp(FUSE, s), p = []; for (let j = 0; j <= 18; j++) { const a = j / 18 * Math.PI; p.push([-Math.cos(a) * w, yc + t * (.93 - .10 * Math.cos(a) ** 2) - .06 + Math.sin(a) ** .9 * h, Z(s)]); } can.push(p); }
    this.canopy = new THREE.Mesh(merge([outward(loft(can, false))]), m.glass()); this.canopy.renderOrder = 15; root.add(this.canopy); this.canopy.castShadow = true;
    { const fr = []; for (const s of [3.62, 5.62]) { const [, w, h] = interp(prof, s), [, , yc, t] = interp(FUSE, s), a = [], b = []; for (let j = 0; j <= 18; j++) { const q = j / 18 * Math.PI; const P = (e, z) => [-Math.cos(q) * (w + e), yc + t * (.93 - .10 * Math.cos(q) ** 2) - .06 + Math.sin(q) ** .9 * (h + e), Z(z)]; a.push(P(.012, s - .035)); b.push(P(.012, s + .035)); } fr.push(outward(loft([a, b], false))); } this.frame = mesh(fr, k.dark);
      this.pilot = new THREE.Group(); const pm = (g, c, r = .8) => { const x = new THREE.Mesh(g, (O ? stdOwn : std)({ color: c, roughness: r })); this.pilot.add(x); }; pm(new THREE.SphereGeometry(.15, 20, 14).scale(1, 1.05, 1.12).translate(0, 1.10, Z(4.5)), 0x2b2e30, .35); pm(new THREE.SphereGeometry(.135, 16, 10).translate(0, 1.10, Z(4.44)), 0x0a0a0c, .08); pm(new THREE.CapsuleGeometry(.19, .3, 4, 12).translate(0, .75, Z(4.58)), 0x3d4a38); pm(new THREE.BoxGeometry(.42, .95, .16).rotateX(.25).translate(0, .82, Z(4.85)), 0x1a1b1c); pm(new THREE.BoxGeometry(.7, .16, .3).translate(0, .72, Z(3.75)), 0x0f1011); root.add(this.pilot); }

    // Weapon bay doors and stowed missiles.
    this.doors = []; for (const q of [1, -1]) { const d = pivot(.98 * q, -.93, Z(8.3)); const x = new THREE.Mesh(new THREE.BoxGeometry(.72, .035, 3.5).translate(-.36 * q, 0, 0), k.bay); x.castShadow = true; d.add(x); d.visible = false; d.userData.q = q; this.doors.push(d); const w = ordnance('agm'); w.position.set(.6 * q, -1.12, Z(8.3)); w.visible = false; root.add(w); d.userData.w = w; }
    // Landing gear.
    this.gear = []; const leg = (x, y, z, h, r, tw, twin) => { const g = pivot(x, y, z); const L = [new THREE.CylinderGeometry(.075, .085, h * .62, 12).translate(0, -h * .31, 0), new THREE.CylinderGeometry(.05, .05, h * .5, 12).translate(0, -h * .7, 0), new THREE.CylinderGeometry(.03, .03, .95, 8).rotateX(.75).translate(0, -h * .38, -.33), new THREE.BoxGeometry(.05, .3, .1).translate(0, -h * .62, .1)]; const s = new THREE.Mesh(merge(L), k.white); s.castShadow = true; g.add(s); const wh = new THREE.Group(); wh.position.y = -h + r; for (const o of twin ? [-.13, .13] : [x > 0 ? .13 : -.13]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r * .72, r * .28, 12, 28).rotateY(Math.PI / 2).scale(tw, 1, 1).translate(o, 0, 0), k.tire); t.castShadow = true; const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * .55, r * .55, .13, 18).rotateZ(Math.PI / 2).translate(o, 0, 0), k.white); wh.add(t, hub); } g.add(wh); const dg = new THREE.Mesh(new THREE.BoxGeometry(.03, .75, 1.0).translate(x ? Math.sign(x) * .32 : .28, -.38, 0), k.skin); dg.castShadow = true; g.add(dg); g.userData = { wh, x }; this.gear.push(g); };
    leg(0, -.55, Z(3.75), GEAR_H - .55, .29, .8, true); leg(1.62, -.75, Z(9.35), GEAR_H - .75, .42, 1.0, false); leg(-1.62, -.75, Z(9.35), GEAR_H - .75, .42, 1.0, false);
    // Navigation lights.
    this.nav = []; for (const [x, y, z, c] of [[5.36, .02, Z(9.6), 0x20ff50], [-5.36, .02, Z(9.6), 0xff2010], [0, .7, Z(13.6), 0xffffff]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 6), new THREE.MeshBasicMaterial({ color: c })); l.material.color.multiplyScalar(10); l.position.set(x, y, z); root.add(l); this.nav.push(l); }
    if (enemy) { this.gear.forEach(g => g.visible = false); }
    this.gearT = 1; this.bayT = 0; this.ab = 0; this.s = { p: 0, r: 0, y: 0 };
  }
  /** Animate surfaces from control inputs. */
  update(dt, c) {
    const s = this.s; s.p = damp(s.p, c.pitch, 12, dt); s.r = damp(s.r, c.roll, 12, dt); s.y = damp(s.y, c.yaw, 12, dt); const flap = c.flaps || 0, brk = c.brake || 0;
    this.flap.forEach((f, i) => { const q = i ? -1 : 1; f.rotation.set(.45 * flap - s.r * q * .35 + brk * .5 * (i ? 1 : 1), -.13 * q * 0, 0); });
    this.stab.forEach((f, i) => { const q = i ? -1 : 1; f.rotation.x = -s.p * .38 - s.r * q * .16; });
    this.rud.forEach((f, i) => f.quaternion.setFromAxisAngle(f.userData.ax, -s.y * .4 + brk * (i ? -.45 : .45)));
    this.gearT = damp(this.gearT, c.gear ? 1 : 0, 3.2, dt); const g = this.gearT; this.gear.forEach((l, i) => { l.visible = g > .03; l.rotation.set(i === 0 ? (1 - g) * 1.7 : (1 - g) * 1.6, 0, i === 0 ? 0 : (1 - g) * .35 * Math.sign(l.userData.x)); l.scale.setScalar(.4 + .6 * g); l.userData.wh.rotation.x -= (c.wheel || 0) * dt / .4; });
    this.bayT = damp(this.bayT, c.bay ? 1 : 0, 9, dt); this.doors.forEach(d => { d.visible = this.bayT > .02; d.rotation.z = d.userData.q * this.bayT * 1.75; d.userData.w.visible = this.bayT > .3 && c.bayLoad; });
    this.ab = damp(this.ab, c.ab ? 1 : 0, 5, dt); const th = c.throttle || 0; this.flameU.uP.value = this.ab; this.flame.visible = this.ab > .02; this.glow.material.uniforms.uP.value = Math.max(th * .28, this.ab); const open = .16 - this.ab * .2 - th * -.03; this.petals.forEach(p => p.rotation.x = open);
    this.nav.forEach((n, i) => n.visible = i < 2 || (U.uTime.value % 1.2) < .08);
  }
}
