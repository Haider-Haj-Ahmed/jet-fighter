// Forest: 3D trees close by, camera-facing impostors rendered from the same models further out. Leaves use subsurface scattering.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch, canvasTex, rng, U, rt } from './core.js';
import { groundH, forestAt, hmap } from './gen.js';

const CELL = 180, PER = 70;
function leafTex() { // left half: conifer bough, right half: broadleaf cluster
  return canvasTex(512, 256, (g, w, h) => {
    const R = rng(11); g.clearRect(0, 0, w, h); g.lineCap = 'round';
    g.strokeStyle = '#3a2f20'; g.lineWidth = 5; g.beginPath(); g.moveTo(4, 128); g.lineTo(236, 128); g.stroke();
    for (let i = 0; i < 900; i++) { const t = R(), x = 6 + t * 235, l = (1 - t * .8) * 105 * (.35 + R() * .65), s = R() > .5 ? 1 : -1; const v = 62 + R() * 62; g.strokeStyle = `rgb(${v * .52},${v * .82},${v * .42})`; g.lineWidth = 1.6 + R() * 2.4; const y0 = 128 + s * l * R(); g.beginPath(); g.moveTo(x, y0); g.lineTo(x + 14 + R() * 12, y0 + s * (6 + R() * 12)); g.stroke(); }
    for (let i = 0; i < 620; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 108, x = 384 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * .95, v = 70 + R() * 75; g.fillStyle = `rgb(${v * .66},${v * .9},${v * .33})`; g.beginPath(); g.ellipse(x, y, 5 + R() * 8, 3 + R() * 4, R() * 3.14, 0, 7); g.fill(); }
  });
}
function tree(kind) { // unit height
  const R = rng(kind + 3), parts = []; const card = (w, h, u0, m) => { const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * .5); g.applyMatrix4(m); parts.push(g); };
  const e = new THREE.Euler(), q = new THREE.Quaternion(), M = () => new THREE.Matrix4();
  if (kind === 0) for (let l = 0; l < 9; l++) { const t = l / 9, y = .12 + t * .82, len = (.23 * (1 - t) + .035), n = l > 6 ? 4 : 6; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + l * 1.3 + R() * .3; e.set(-Math.PI / 2 + .1, 0, 0); const m = M().makeRotationY(a).multiply(M().makeTranslation(len * .5, y, 0)).multiply(M().makeRotationZ(-.42 + t * .3)).multiply(M().makeRotationX(-1.15)); card(len, len * .95, 0, m); } }
  else for (let i = 0; i < 26; i++) { const a = R() * 6.283, b = Math.acos(1 - 1.7 * R()), r = .22 + R() * .06; q.setFromEuler(e.set(R() * 3, R() * 6, R() * 3)); const m = M().compose(new THREE.Vector3(Math.sin(b) * Math.cos(a) * r, .62 + Math.cos(b) * r * 1.15, Math.sin(b) * Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1)); card(.34, .34, .5, m); }
  const f = mergeGeometries(parts), p = f.attributes.position, n = f.attributes.normal, c = kind ? .6 : .35; // puffed normals make foliage shade as a volume
  const ao = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, (y - c) * .7, z) || 1; n.setXYZ(i, x / l, Math.max(.15, (y - c) / l + .35), z / l); const v = Math.min(1, .38 + Math.hypot(x, z) * (kind ? 2 : 2.8) + y * .25); ao.set([v, v, v], i * 3); } f.setAttribute('color', new THREE.BufferAttribute(ao, 3));
  const tr = new THREE.CylinderGeometry(kind ? .012 : .004, kind ? .026 : .02, kind ? .55 : .9, 6, 1).translate(0, kind ? .27 : .45, 0); const uv = tr.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, .012, .5); const cl = new Float32Array(tr.attributes.position.count * 3).fill(.7); tr.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  return mergeGeometries([f, tr]);
}
export class Trees {
  constructor(r, scene, dist) {
    this.dist = dist; this.near = 330;  const tx = leafTex(); this.map = tx; const g = [tree(0), tree(1)]; const nearU = this.nearU = { value: this.near }; this.farU = { value: dist };
    // Impostor atlas.
    const at = rt(512, 512, { type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), sc = new THREE.Scene(), oc = new THREE.OrthographicCamera(-.6, .6, 1.02, -.02, -5, 5), bm = new THREE.MeshBasicMaterial({ map: tx, alphaTest: .4, side: THREE.DoubleSide, vertexColors: true });
    const cc = new THREE.Color(), ca = r.getClearAlpha(); r.getClearColor(cc); r.setClearColor(0x1c2612, 0); at.scissorTest = false; oc.updateMatrixWorld();
    r.setRenderTarget(at); r.clear(); r.autoClear = false; g.forEach((q, i) => { const m = new THREE.Mesh(q, bm); sc.add(m); at.viewport.set(i * 256, 0, 256, 512); r.setRenderTarget(at); r.render(sc, oc); sc.remove(m); }); r.autoClear = true; r.setClearColor(cc, ca); r.setRenderTarget(null); this.atlas = at;
    const leafy = { sss: true, normal: 'sssCol=diffuseColor.rgb*vec3(1.5,1.7,.45);sssAmt=1.05;' };
    // Near trees.
    const nm = () => patch(new THREE.MeshStandardMaterial({ map: tx, alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, roughness: .85, metalness: 0, envMapIntensity: .7 }), { key: 'tree', ...leafy, vpars: 'uniform float uTime;', vert: '{vec3 ip=instanceMatrix[3].xyz;float s=sin(uTime*1.3+ip.x*.1+ip.z*.13)+.5*sin(uTime*2.9+ip.x*.3);transformed.xz+=vec2(.006,.004)*s*transformed.y*transformed.y;}', normal: 'normal*=gl_FrontFacing?1.:-1.;' + leafy.normal, color: 'diffuseColor.rgb*=vec3(.75+.5*fract(sin(dot(floor(vWPos.xz/12.),vec2(12.9,78.2)))*437.5));' });
    this.nearM = g.map(q => { const m = new THREE.InstancedMesh(q, nm(), 900); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.renderOrder = 1; scene.add(m); return m; });
    // Far impostors live in a ring buffer of cells that follows the camera.
    this.N = Math.ceil(dist * 2 / CELL); const n = this.N * this.N * PER; this.arr = new Float32Array(n * 4); this.cells = new Int32Array(this.N * this.N * 2).fill(1e9);
    const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); ig.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); ig.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); ig.setIndex([0, 1, 2, 0, 2, 3]);
    this.ia = new THREE.InstancedBufferAttribute(this.arr, 4); this.ia.setUsage(THREE.DynamicDrawUsage); ig.setAttribute('aT', this.ia); ig.instanceCount = n;
    const fm = patch(new THREE.MeshStandardMaterial({ map: at.texture, alphaTest: .3, roughness: .9, metalness: 0, side: THREE.DoubleSide, envMapIntensity: .75 }), { key: 'treefar', ...leafy, uniforms: { uNear: nearU, uFar: this.farU }, vpars: 'attribute vec4 aT;uniform vec3 uCam;uniform float uNear,uFar;varying vec2 vQ;',
      vert: '{vec3 b=aT.xyz;float s=floor(aT.w);float k=fract(aT.w)*2.;float d=distance(b.xz,uCam.xz);float on=step(uNear,d)*(1.-smoothstep(uFar*.86,uFar*.98,d))*step(.1,s);vec3 f=uCam-b;vec3 rt=normalize(vec3(f.z,0.,-f.x)+1e-5);vec3 up=normalize(mix(vec3(0,1,0),normalize(cross(normalize(f),rt)),.55*smoothstep(.2,.95,normalize(f).y)));vQ=position.xy;transformed=b+(rt*position.x*1.2*s*.5*2.+up*position.y*s*1.02)*on-vec3(0,s*.02,0);vMapUv=vec2((position.x+.5)*.5+step(.5,k)*.5,position.y);}',
      pars: 'varying vec2 vQ;', color: 'diffuseColor.rgb*=.8+.4*fract(sin(dot(floor(vWPos.xz/16.),vec2(12.9,78.2)))*437.5);diffuseColor.rgb*=.55+.6*vQ.y;', normal: '{vec3 V=normalize(uCam-vWPos);vec3 R=normalize(vec3(V.z,0.,-V.x));vec3 wn=normalize(R*vQ.x*1.7+vec3(0,.35+vQ.y*.5,0)+V*.7);normal=normalize((viewMatrix*vec4(wn,0.)).xyz);}' + leafy.normal });
    this.far = new THREE.Mesh(ig, fm); this.far.frustumCulled = false; this.far.receiveShadow = true; this.far.renderOrder = 2; scene.add(this.far); this.lastC = null; this.tmp = [];
  }
  fill(cx, cz, slot) {
    const R = rng((cx * 73856093) ^ (cz * 19349663)), a = this.arr; let o = slot * PER * 4;
    for (let i = 0; i < PER; i++, o += 4) { const x = (cx + R()) * CELL, z = (cz + R()) * CELL, p = R(), sz = R(), kd = R(); const f = forestAt(x, z); if (f > .12 + p * .55 || (p < .012 && f >= 0 && groundH(x, z) > 9 && this.open(x, z))) { const h = groundH(x, z); if (h < 6) { a[o + 3] = 0; continue; } const con = h > 330 + kd * 500 || kd < .3; a[o] = x; a[o + 1] = h - .3; a[o + 2] = z; a[o + 3] = Math.floor(9 + sz * sz * 15) + (con ? .1 : .7); } else a[o + 3] = 0; }
  }
  quality(q) { this.near = this.nearU.value = q.near; this.farU.value = Math.min(this.dist, q.trees); this.lastC = null; }
  open(x, z) { for (const p of this.avoid) if (Math.abs(x - p[0]) < p[2] + 80 && Math.abs(z - p[1]) < p[3] + 80) return false; return groundH(x, z) < 700; }
  update(cam) {
    const N = this.N, cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL), H = N >> 1; if (this.lastC && this.lastC[0] === cx && this.lastC[1] === cz && !this.pending) return;
    this.lastC = [cx, cz]; let n = 0; const lim = this.boot ? 160 : 1e9; this.pending = false; this.ia.clearUpdateRanges();
    for (let j = -H; j < N - H; j++) for (let i = -H; i < N - H; i++) { const x = cx + i, z = cz + j, s = (((z % N) + N) % N) * N + ((x % N) + N) % N; if (this.cells[s * 2] === x && this.cells[s * 2 + 1] === z) continue; if (n++ > lim) { this.pending = true; continue; } this.cells[s * 2] = x; this.cells[s * 2 + 1] = z; this.fill(x, z, s); this.ia.addUpdateRange(s * PER * 4, PER * 4); }
    if (n > 400) this.ia.clearUpdateRanges(); if (n) this.ia.needsUpdate = true; this.boot = true;
    const c = [0, 0], m = new THREE.Matrix4(), a = this.arr, r = Math.ceil((this.near + CELL) / CELL), R2 = (this.near + 190) ** 2;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const s = ((((cz + j) % N) + N) % N) * N + (((cx + i) % N) + N) % N; for (let k = 0; k < PER; k++) { const o = (s * PER + k) * 4, w = a[o + 3]; if (w < 1) continue; if ((a[o] - cam.x) ** 2 + (a[o + 2] - cam.z) ** 2 > R2) continue; const t = w % 1 > .5 ? 1 : 0; if (c[t] >= 900) continue; const s2 = Math.floor(w), an = (a[o] * 7.3) % 6.28, C = Math.cos(an) * s2, S = Math.sin(an) * s2; m.set(C, 0, S, a[o], 0, s2, 0, a[o + 1], -S, 0, C, a[o + 2], 0, 0, 0, 1); this.nearM[t].setMatrixAt(c[t]++, m); } }
    this.nearM.forEach((q, i) => { q.count = c[i]; q.instanceMatrix.needsUpdate = true; });
  }
}
