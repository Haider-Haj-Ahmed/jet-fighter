// Airport buildings and the aircraft carrier.
import * as THREE from 'three';
import { std, canvasTex, normalFrom, rng, V3, U } from './core.js';
import { merge, at, loft } from './jet.js';
import { AIRFIELD, CARRIER } from './layout.js';

const box = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => at(new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry), cyl = (r, h, x = 0, y = 0, z = 0, n = 16, r2 = r) => at(new THREE.CylinderGeometry(r2, r, h, n), x, y, z);
/** Box-projected texture coordinates so panels keep one scale everywhere. */
export function boxUV(g, s) { const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); const [a, b] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; u[i * 2] = a / s; u[i * 2 + 1] = b / s; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; }
let T = null;
export function kit() {
  if (T) return T;
  const speck = (g, w, h, n, a, seed) => { const R = rng(seed); for (let i = 0; i < n; i++) { g.globalAlpha = a * R(); g.fillStyle = R() > .5 ? '#fff' : '#000'; const r = 1 + R() * 14; g.beginPath(); g.ellipse(R() * w, R() * h, r, r * (.5 + R()), 0, 0, 7); g.fill(); } g.globalAlpha = 1; };
  const pair = (draw, k, p) => { const h = canvasTex(512, 512, (g, w, hh) => draw(g, w, hh, true), false); return std({ map: canvasTex(512, 512, (g, w, hh) => draw(g, w, hh, false)), normalMap: normalFrom(h, k), ...p }, { key: 'std' }); };
  const corr = pair((g, w, h, H) => { for (let x = 0; x < w; x++) { const v = .5 + .5 * Math.sin(x / w * Math.PI * 2 * 16); g.fillStyle = H ? `rgb(${v * 255},${v * 255},${v * 255})` : `rgb(${196 + v * 12},${200 + v * 12},${200 + v * 12})`; g.fillRect(x, 0, 1, h); } if (!H) { speck(g, w, h, 500, .10, 2); const R = rng(4); for (let i = 0; i < 60; i++) { g.globalAlpha = .12 * R(); g.fillStyle = '#5b3a20'; g.fillRect(R() * w, 0, 2 + R() * 5, R() * h); } g.globalAlpha = 1; } }, 3, { roughness: .55, metalness: .3 });
  const conc = pair((g, w, h, H) => { g.fillStyle = H ? '#999' : '#a9a69e'; g.fillRect(0, 0, w, h); speck(g, w, h, 1500, H ? .1 : .09, 5); g.strokeStyle = H ? '#222' : '#6d6a64'; g.lineWidth = 3; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(0, i * 256); g.lineTo(w, i * 256); g.moveTo(i * 256, 0); g.lineTo(i * 256, h); g.stroke(); } }, 1.4, { roughness: .88, metalness: 0 });
  const hull = pair((g, w, h, H) => { g.fillStyle = H ? '#999' : '#7c8488'; g.fillRect(0, 0, w, h); speck(g, w, h, 700, H ? .05 : .08, 9); g.strokeStyle = H ? '#444' : '#626a6e'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.strokeRect((i % 2) * 256, i * 128, 256, 128); g.strokeRect((i % 2) * 256 - 256, i * 128, 256, 128); } if (!H) { const R = rng(14); for (let i = 0; i < 90; i++) { g.globalAlpha = .16 * R(); g.fillStyle = '#6a3a1c'; g.fillRect(R() * w, R() * h, 2 + R() * 4, 30 + R() * 160); } g.globalAlpha = 1; } }, 1.2, { roughness: .6, metalness: .25 });
  const winT = (lit) => canvasTex(256, 256, (g, w, h) => { const R = rng(3); g.fillStyle = lit ? '#000' : '#b7ada0'; g.fillRect(0, 0, w, h); if (!lit) speck(g, w, h, 300, .08, 3); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = lit ? (R() > .55 ? '#ffcf8a' : '#000') : '#1d262c'; g.fillRect(x * 64 + 16, y * 64 + 14, 32, 34); } });
  const house = std({ map: winT(false), emissiveMap: winT(true), emissive: 0xffffff, emissiveIntensity: 0, roughness: .8 }, { key: 'std' });
  const c = (color, roughness = .7, metalness = 0) => std({ color, roughness, metalness }, { key: 'std' });
  return T = { corr, conc, hull, house, roof: c(0x7a3f2c, .85), dark: c(0x16181a, .6, .3), glass: std({ color: 0x0c1a20, roughness: .05, metalness: .7, envMapIntensity: 1.4 }, { key: 'std' }), yellow: c(0xc48a12, .6), white: c(0xcfd2d0, .5), red: c(0xa02414, .6), green: c(0x3d4a30, .8), grey: c(0x6b7072, .6, .3), lamps: [] };
}
export function add(par, g, m, sh = true) { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = sh; par.add(x); return x; }

function hangar(w, d, h) { // arched steel hangar, open at the front (+x)
  const a = [], b = [], n = 18; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI, y = Math.pow(Math.sin(t), .7) * h, z = -Math.cos(t) * w / 2; a.push([-d / 2, y, z]); b.push([d / 2, y, z]); }
  const g = loft([a, b], false), g2 = g.clone(); const ix = g2.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g2.computeVertexNormals(); g2.scale(1, .985, .985);
  const back = new THREE.CircleGeometry(1, 24, 0, Math.PI).scale(w / 2, h, 1).rotateY(-Math.PI / 2).translate(-d / 2, 0, 0); const back2 = back.clone().rotateY(Math.PI).translate(-d, 0, 0); return [g, g2, back, back2];
}
export function airport(scene, y) {
  const k = kit(), G = new THREE.Group(); G.position.set(AIRFIELD.x, y, AIRFIELD.z); scene.add(G); const S = [];
  for (let i = 0; i < 5; i++) { const g = merge(hangar(46, 42, 15).map(q => boxUV(q.index ? q.toNonIndexed() : q, 6))); g.translate(-452, 0, -270 + i * 62); add(G, g, k.corr); add(G, box(42, .3, 45, -452, .05, -270 + i * 62), k.grey); S.push([-452, -270 + i * 62, 24, 24, 15]); }
  // Control tower.
  add(G, boxUV(merge([cyl(5.2, 34, -455, 17, 90, 8, 4.2), box(34, 9, 20, -462, 4.5, 104), cyl(8, 1.4, -455, 34, 90, 8), cyl(8.3, 1.2, -455, 41.5, 90, 8)]), 8), k.conc); add(G, cyl(6.6, 6, -455, 38, 90, 8, 8), k.glass); add(G, merge([cyl(.25, 12, -455, 48, 90), box(5, 1.4, .6, -455, 46, 90)]), k.red); this_radar = add(G, merge([box(7, 2.4, .4, 0, 0, 0), cyl(.3, 3, 0, -1.8, 0)]), k.white); this_radar.position.set(-470, 14, 104);
  // Terminal, barracks, fuel farm, trucks.
  add(G, boxUV(merge([box(26, 12, 90, -470, 6, 200), box(16, 8, 60, -478, 4, 290)]), 13), k.house); add(G, merge([box(28, .8, 92, -470, 12.4, 200), box(18, .8, 62, -478, 8.4, 290)]), k.grey);
  const tk = []; for (let i = 0; i < 6; i++) tk.push(cyl(8, 11, -480 - (i % 2) * 22, 5.5, -355 - Math.floor(i / 2) * 24, 28)); add(G, merge(tk), k.white);
  const tr = [], ca = [], wh = []; const R = rng(5); for (let i = 0; i < 14; i++) { const x = -400 + R() * 25, z = -300 + R() * 620; tr.push(box(2.4, 2.2, 5.5, x, 1.9, z)); ca.push(box(2.3, 1.7, 1.9, x, 1.6, z - 3.9)); for (const a of [-1.1, 1.1]) for (const b of [-3.6, .8, 2]) wh.push(at(new THREE.CylinderGeometry(.5, .5, .4, 12), x + a, .5, z + b, 0, 0, Math.PI / 2)); } add(G, merge(tr), k.green); add(G, merge(ca), k.yellow); add(G, merge(wh), k.dark);
  // Apron floodlights and runway edge lights.
  const po = [], la = []; for (let z = -330; z <= 330; z += 110) { po.push(cyl(.22, 20, -425, 10, z)); la.push(box(1, .5, 4, -424.6, 20, z)); } add(G, merge(po), k.grey); const lm = new THREE.MeshBasicMaterial({ color: 0xffe0b0 }); add(G, merge(la), lm, false); k.lamps.push(lm);
  const lights = (list, c) => { const m = new THREE.InstancedMesh(new THREE.SphereGeometry(.15, 6, 4), new THREE.MeshBasicMaterial({ color: c }), list.length), q = new THREE.Matrix4(); list.forEach((p, i) => m.setMatrixAt(i, q.makeTranslation(...p))); m.frustumCulled = false; G.add(m); m.material.userData.c = new THREE.Color(c); k.lamps.push(m.material); };
  const e = [], gr = [], rd = [], bl = []; for (let z = -1500; z <= 1500; z += 60) { e.push([-26.5, .35, z], [26.5, .35, z]); bl.push([-168, .3, z], [-192, .3, z]); } for (let x = -24; x <= 24; x += 4) { gr.push([x, .3, 1504]); rd.push([x, .3, -1504]); } for (let i = 1; i < 14; i++) for (const x of [-1.5, 0, 1.5]) e.push([x, .8, 1504 + i * 30]); lights(e, 0xffe9c0); lights(gr, 0x30ff60); lights(rd, 0xff3020); lights(bl, 0x3060ff);
  // Perimeter road blast walls and windsock.
  add(G, merge([cyl(.12, 8, 60, 4, 1200), at(new THREE.CylinderGeometry(.25, .6, 3.6, 12, 1, true), 61.9, 7.8, 1200, 0, 0, Math.PI / 2 + .15)]), k.red);
  return { group: G, solids: S.map(s => [s[0] + AIRFIELD.x, s[1] + AIRFIELD.z, s[2], s[3], y + s[4]]), radar: this_radar };
}
let this_radar;

export const DECK_Y = 19.5;
/** Nimitz-scale carrier. Local -z is the bow. */
export function carrier(scene) {
  const k = kit(), G = new THREE.Group(); G.position.set(CARRIER.x, 0, CARRIER.z); scene.add(G);
  // Deck outline (x, z), clockwise from the port bow.
  const out = [[-14, -166], [14, -166], [20, -158], [22, -60], [33, -46], [38, -30], [38, 62], [31, 78], [31, 128], [24, 140], [24, 162], [-22, 162], [-24, 120], [-39, 104], [-41, -8], [-33, -44], [-20, -72], [-19, -150]];
  this_out = out; const sh = new THREE.Shape(out.map(p => new THREE.Vector2(p[0], -p[1])));
  const W = 90, L = 340, tex = (kind) => canvasTex(1024, 4096, (g, w, h) => {
    const X = x => (x / W + .5) * w, Y = z => (z / L + .5) * h, R = rng(21), H = kind === 'h', px = w / W; g.fillStyle = H ? '#888' : kind === 'r' ? '#e0e0e0' : '#4a4c4e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.globalAlpha = .06 * R(); g.fillStyle = R() > .5 ? '#fff' : '#000'; const r = 2 + R() * 26; g.beginPath(); g.ellipse(R() * w, R() * h, r * .5, r, 0, 0, 7); g.fill(); } g.globalAlpha = 1;
    g.save(); g.translate(X(-11), Y(20)); g.rotate(-.155); // landing area, angled to port
    if (!H) { for (let i = 0; i < 500; i++) { g.globalAlpha = .10 * R(); g.fillStyle = kind === 'r' ? '#555' : '#0c0c0d'; g.fillRect((R() - .5) * 9 * px, (-70 + R() * 180) * h / L, 1 + R() * 4, 80 + R() * 420); } g.globalAlpha = 1; }
    const ln = (x, y0, y1, wd, c, dash) => { g.strokeStyle = c; g.lineWidth = wd * px; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x * px, y0 * h / L); g.lineTo(x * px, y1 * h / L); g.stroke(); g.setLineDash([]); };
    if (kind === 'c') { ln(-12, -120, 132, .5, '#d6d6d2'); ln(12, -120, 132, .5, '#d6d6d2'); ln(0, -120, 132, .7, '#d6d6d2', [70, 50]); ln(-15, -120, 132, .35, '#b98a1c'); ln(15, -120, 132, .35, '#a33020', [30, 22]); }
    for (let i = 0; i < 4; i++) { g.fillStyle = H ? '#fff' : kind === 'r' ? '#444' : '#1b1c1d'; g.fillRect(-15 * px, (62 + i * 12.5) * h / L, 30 * px, 3); } g.restore();
    if (kind === 'c') { g.strokeStyle = '#c9c9c5'; g.lineWidth = .4 * px; g.beginPath(); out.forEach((p, i) => { const x = X(p[0] * .97), y = Y(p[1] * .985); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.stroke(); g.fillStyle = '#d2d2ce'; g.save(); g.translate(X(0), Y(-146)); g.rotate(Math.PI); g.font = '800 150px Arial Narrow, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.scale(1.2, 1.15); g.rotate(Math.PI); g.fillText('78', 0, 0); g.restore(); }
    for (const x of [-8, 11]) { g.fillStyle = H ? '#111' : kind === 'r' ? '#666' : '#141516'; g.fillRect(X(x) - 3, Y(-160), 6, 95 * h / L); if (kind === 'c') { g.fillStyle = '#c4c4c0'; g.fillRect(X(x) - 11, Y(-160), 3, 95 * h / L); g.fillRect(X(x) + 8, Y(-160), 3, 95 * h / L); } }
    g.strokeStyle = H ? '#222' : '#1f2022'; g.lineWidth = 4; for (const [x, z] of [[29, -20], [29, 10], [29, 100], [-31, 84]]) g.strokeRect(X(x) - 8 * px, Y(z) - 11 * h / L, 16 * px, 22 * h / L);
    g.fillStyle = H ? '#444' : '#2a2c2d'; for (let z = -160; z < 160; z += 5) for (let x = -36; x < 36; x += 5) { g.beginPath(); g.arc(X(x), Y(z), 2.2, 0, 7); g.fill(); }
  }, kind === 'c');
  const dg = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, DECK_Y, 0), p = dg.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / W + .5; uv[i * 2 + 1] = .5 - p.getZ(i) / L; } dg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const ht = tex('h'), dm = std({ map: tex('c'), normalMap: normalFrom(ht, 1.2), roughnessMap: tex('r'), roughness: .85, metalness: .1 }, { key: 'std' }); add(G, dg, dm);
  // Hull lofted from the deck edge down to a fine bow at the waterline.
  const N = 90, ring = (y, f) => { const r = []; for (let i = 0; i < N; i++) { const t = i / N * 2, side = t < 1 ? 1 : -1, q = t < 1 ? t : 2 - t, z = -160 + q * 320; r.push([side * f(z), y, z * (y < 6 ? .985 : 1)]); } return r; }; const deckHalf = z => { const c = Math.max(0, Math.min(1, (z + 160) / 60)); return 13 + 7 * c; }, wl = z => 19.5 * Math.pow(Math.min(1, Math.max(0, (z + 158) / 92)), .62) * (1 - .3 * Math.max(0, (z - 110) / 50)) + .15;
  const hu = loft([ring(-6, wl), ring(0, wl), ring(7, z => (wl(z) + deckHalf(z)) / 2 + .3), ring(13, deckHalf), ring(DECK_Y - 1.8, z => deckHalf(z) + .2)]); { const n = hu.attributes.normal, q = hu.attributes.position; let s = 0; for (let i = 0; i < q.count; i++) s += n.getX(i) * q.getX(i); if (s < 0) { const a = hu.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } hu.computeVertexNormals(); } } add(G, boxUV(hu.toNonIndexed(), 14), k.hull);
  // Flight deck slab overhang, sponsons, boot stripe.
  const slab = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, DECK_Y - 2.42, 0); add(G, boxUV(slab, 10), k.hull);
  const sp = []; for (const [x, z, w, l] of [[27, 10, 18, 110], [26, 105, 10, 46], [-29, 45, 20, 120], [-26, -30, 12, 40]]) sp.push(box(w, 6, l, x, 14.5, z)); add(G, boxUV(merge(sp), 10), k.hull);
  // Island superstructure.
  const I = []; for (const [w, h, l, x, y, z] of [[9, 9, 34, 32, 4.5, 26], [8.4, 5, 28, 32, 11.5, 24], [9.6, 3.6, 22, 32, 15.8, 22], [7, 4, 16, 32, 19.6, 24], [3, 14, 3, 32, 27, 26], [1, 10, 1, 32, 37, 26], [9, .5, 1.2, 32, 30, 26], [6, .5, 1, 32, 34, 26]]) I.push(box(w, h, l, x, DECK_Y + y, z)); add(G, boxUV(merge(I), 7), k.hull);
  add(G, merge([box(10, 1.3, 22.6, 32, DECK_Y + 16.2, 22), box(8.8, 1.1, 28.6, 32, DECK_Y + 12.4, 24)]), k.glass); add(G, merge([box(9.7, 1.3, 8, 32, DECK_Y + 15.9, 34), at(new THREE.SphereGeometry(2, 18, 12), 32, DECK_Y + 24, 18), at(new THREE.SphereGeometry(1.4, 18, 12), 32, DECK_Y + 23.4, 31)]), k.white); const rad = add(G, merge([box(8, 3, .5), box(.5, 3, .5, 0, -2, 0)]), k.dark); rad.position.set(32, DECK_Y + 35, 21);
  // Parked aircraft tractors, deck edge antennas, jet blast deflectors, safety nets.
  add(G, merge([box(3.2, 1.3, 1.8, 24, DECK_Y + .7, -10), box(3.2, 1.3, 1.8, 26, DECK_Y + .7, 70), box(2, 3.4, 1.4, 27, DECK_Y + 1.7, 50)]), k.yellow); this_jbd = [-8, 11].map(x => { const j = new THREE.Group(); j.position.set(CARRIER.x + x, DECK_Y, CARRIER.z - 50); add(j, box(11, .15, 4.6, 0, 0, -2.3), k.dark); scene.add(j); j.rotation.x = 0; return j; });
  const nets = []; out.forEach((a, i) => { const b = out[(i + 1) % out.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), g = box(l, .12, 1.4, 0, 0, 0); const an = Math.atan2(b[1] - a[1], b[0] - a[0]); g.rotateY(-an); const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; g.translate(cx + nx * .7, DECK_Y - .7, cz + nz * .7); nets.push(g); }); add(G, merge(nets), k.dark);
  const wires = []; for (let i = 0; i < 4; i++) wires.push(at(new THREE.CylinderGeometry(.05, .05, 30, 5).rotateZ(Math.PI / 2), -11 + Math.sin(.155) * (62 + i * 12.5), DECK_Y + .1, 20 + Math.cos(.155) * (62 + i * 12.5), 0, .155)); add(G, merge(wires), k.dark);
  const lm = new THREE.MeshBasicMaterial({ color: 0xffdca0 }), dl = []; out.forEach((a, i) => { const b = out[(i + 1) % out.length]; for (let t = 0; t < 1; t += .2) dl.push(at(new THREE.SphereGeometry(.16, 6, 4), a[0] + (b[0] - a[0]) * t, DECK_Y + .1, a[1] + (b[1] - a[1]) * t)); }); add(G, merge(dl), lm, false); k.lamps.push(lm);
  return { group: G, radar: rad, jbd: this_jbd };
}
let this_out, this_jbd;
export function onDeck(x, z) { x -= CARRIER.x; z -= CARRIER.z; if (Math.abs(x) > 45 || Math.abs(z) > 170 || !this_out) return false; let c = false; for (let i = 0, j = this_out.length - 1; i < this_out.length; j = i++) { const a = this_out[i], b = this_out[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
export const islandHit = (x, y, z) => Math.abs(x - CARRIER.x - 32) < 7 && Math.abs(z - CARRIER.z - 26) < 20 && y < DECK_Y + 22 && y > DECK_Y - 5;
export function town(scene, cx, cz, hf) { // villages with lit windows at night
  const k = kit(), R = rng(77), a = [], b = [], sol = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let n = 0; n < 4; n++) { if (R() < .12) continue; const w = 12 + R() * 9, d = 11 + R() * 7, h = i * i + j * j < 3 ? 9 + Math.floor(R() * 5) * 3 : 5 + Math.floor(R() * 2) * 3, x = cx + i * 120 + 60 + (n & 1 ? 24 : -24) + (R() - .5) * 8, z = cz + j * 120 + 60 + (n & 2 ? 25 : -25) + (R() - .5) * 8; if (Math.abs(x - cx) > 290 || Math.abs(z - cz) > 290) continue; const y = hf(x, z); a.push(boxUV(box(w, h + 2, d, x, y + h / 2 - 1, z), 12)); if (h < 10) { const r = new THREE.CylinderGeometry(0.01, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w * 1.12, 4.2, d * 1.12).translate(x, y + h + 2, z); b.push(r); } else b.push(box(w + .6, .7, d + .6, x, y + h + .3, z)); sol.push([x, z, w / 2, d / 2, y + h + 2]); }
  add(scene, merge(a), k.house); add(scene, merge(b), k.roof); return sol;
}
