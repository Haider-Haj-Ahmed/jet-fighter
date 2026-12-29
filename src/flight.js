// Flight dynamics: fly-by-wire rate commands on top of real lift, drag, thrust and air density.
import * as THREE from 'three';
import { V3, clamp, damp, smooth, lerp } from './core.js';
import { groundH, groundN } from './gen.js';
import { onDeck, islandHit, DECK_Y } from './places.js';
import { GEAR_H } from './jet.js';
import { AIRFIELD, CARRIER } from './layout.js';

const S = 42.7, MASS = 19500, G = 9.81, X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1); export const CEIL = 15240;
export class Flight {
  constructor() { this.p = V3(); this.v = V3(); this.q = new THREE.Quaternion(); this.w = V3(); this.thr = 0; this.gear = true; this.reset(); }
  reset() { this.dead = false; this.ground = null; this.g = 1; this.aoa = 0; this.fuel = 1; this.stall = false; this.cat = 0; this.trap = false; this.w.set(0, 0, 0); this.brake = false; this.engine = 0; }
  dir(a, o = V3()) { return o.copy(a).applyQuaternion(this.q); }
  get fwd() { return this.dir(Z).negate(); }
  surface() { const d = onDeck(this.p.x, this.p.z) && this.p.y > DECK_Y - 3; return d ? { h: DECK_Y, deck: true } : { h: Math.max(0, groundH(this.p.x, this.p.z)), deck: false }; }
  paved() { const x = this.p.x - AIRFIELD.x, z = this.p.z - AIRFIELD.z; return (Math.abs(x) < 30 && Math.abs(z) < 1530) || (x > -425 && x < 0 && Math.abs(z) < 1500 && (Math.abs(x + 180) < 13 || Math.abs(z) < 360 || Math.abs(Math.abs(z) - 740) < 13 || Math.abs(z) > 1475)); }
  /** Returns an event name when something notable happens. */
  step(dt, c) {
    let ev = null; const p = this.p, v = this.v, q = this.q, V = v.length(), rho = 1.225 * Math.exp(-p.y / 9000), qd = .5 * rho * V * V, a = 340 - p.y * .0037; this.mach = V / Math.max(295, a);
    this.engine = damp(this.engine, this.thr, 1.6, dt); const ab = this.engine > .93; this.ab = ab;
    const f = this.dir(Z).negate(), u = this.dir(Y), r = this.dir(X);
    const lv = v.clone().applyQuaternion(q.clone().invert()), sp = Math.max(1, -lv.z), aoa = V > 5 ? Math.atan2(-lv.y, sp) : 0, beta = V > 5 ? Math.atan2(lv.x, sp) : 0; this.aoa = aoa;
    const flaps = this.gear ? 1 : 0; let CL = .08 + flaps * .30 + 4.3 * aoa; const st = .56; if (Math.abs(aoa) > st) CL *= Math.max(.35, 1 - (Math.abs(aoa) - st) * 2.2); CL = clamp(CL, -1.3, 2.05); this.stall = (Math.abs(aoa) > .5 && V < 110) || (V < 62 && !this.ground);
    const wave = .030 * smooth(.88, 1.12, this.mach) * (1 - .35 * smooth(1.2, 1.8, this.mach)); const CD = .0165 + wave + .105 * CL * CL + (this.gear ? .028 : 0) + (this.brake ? .075 : 0) + Math.abs(beta) * .2;
    const th = Math.pow(rho / 1.225, .72) * (ab ? 191000 : 125000 * Math.pow(this.engine / .93, 1.25)) * (1 + .18 * Math.min(1.5, this.mach)) * (this.fuel > 0 ? 1 : 0);
    const F = f.clone().multiplyScalar(th); if (V > 1) { const vd = v.clone().divideScalar(V), ld = V3().crossVectors(r, vd).negate().normalize(); if (ld.dot(u) < 0) ld.negate(); F.addScaledVector(ld, CL * qd * S).addScaledVector(vd, -CD * qd * S).addScaledVector(r, -beta * qd * S * 1.1); }
    this.fuel = Math.max(0, this.fuel - dt * (ab ? .00105 : .00006 + this.engine * .00028)); const acc = F.divideScalar(MASS); this.g = damp(this.g, acc.dot(u) / G, 8, dt); acc.y -= G;
    if (p.y > CEIL) acc.y -= (p.y - CEIL) * .06; // thin air wins
    // Rate commands limited by available lift and a 9 g ceiling.
    const auth = smooth(18, 125, V) * (this.stall ? .45 : 1), gMax = 9.2 * G / Math.max(V, 90); let pr = c.pitch * Math.min(.95, gMax) * auth; if (c.pitch < 0) pr *= .5; if (this.gear) pr *= .55; if (aoa > .42 && pr > 0) pr *= clamp(1 - (aoa - .42) * 7); let rr = -c.roll * 3.6 * auth * lerp(1, .55, smooth(.2, .5, Math.abs(aoa))); const yr = -c.yaw * .42 * auth;
    // Turn assist: A and D ask for a bank angle, the jet swings round at constant height, and letting go levels the wings.
    // Adding pitch input (S or W) hands back full manual control for loops, rolls and hard turns.
    const bank = Math.atan2(-r.y, u.y), help = c.assist && c.pitch === 0 && !this.ground && !this.stall ? smooth(.2, .5, Math.hypot(r.y, u.y)) : 0; let tx = 0, ty = 0;
    if (help) { const cmd = c.roll ? clamp((c.roll * 1.27 - bank) * 2.2, -1, 1) : clamp(-bank * 1.1, -.4, .4); rr = lerp(rr, -cmd * 3.6 * auth, help); if (Math.abs(bank) < 1.6) { const rate = help * (1 + .55 * Math.abs(c.roll)) * G * Math.tan(clamp(bank, -1.27, 1.27)) / Math.max(V, 90); tx = rate * Math.sin(bank); ty = -rate * Math.cos(bank); } }
    const w = this.w; w.x = damp(w.x, pr, 6.5, dt); w.z = damp(w.z, rr, 7.5, dt); w.y = damp(w.y, yr, 4, dt);
    const trim = this.ground ? 0 : clamp(qd / 9000); // weathervane: the nose follows the airflow
    let wx = w.x + tx, wy = w.y + ty - beta * 1.5 * trim; if (this.stall) wx -= .35;
    if (!this.ground) { q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(wx * dt, wy * dt, w.z * dt))).normalize(); if (!help && c.roll === 0 && Math.abs(r.y) < .12 && u.y > 0) q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, -r.y * 1.4 * dt)).normalize(); }
    const s = this.surface();
    if (this.ground) {
      const pave = s.deck || this.paved(), hd = Math.atan2(-f.x, -f.z); let vf = (v.x * f.x + v.z * f.z) / Math.hypot(f.x, f.z); const steer = clamp(c.yaw + c.roll * .8, -1, 1);
      if (this.cat > 0) { this.cat -= dt; vf += 33 * dt; if (c.pitch > -.1) c.pitch = Math.max(c.pitch, 0); if (this.cat <= 0) ev = 'launched'; }
      if (this.trap) { vf = Math.max(0, vf - this.trapA * dt); if (vf < .6) { this.trap = false; vf = 0; this.thr = this.engine = 0; } } else vf += th / MASS * dt - vf * Math.abs(vf) * .5 * rho * CD * S / MASS * dt; const mu = this.trap ? 0 : this.brake ? 6.2 : pave ? .16 : 1.3; vf -= Math.sign(vf) * Math.min(Math.abs(vf), mu * dt);
      if (this.held) vf = 0;
      const nh = hd + -steer * dt * clamp(vf / 9, -1, 1) * lerp(.75, .10, smooth(8, 70, vf)); this.rot = damp(this.rot || 0, vf > 58 && c.pitch > 0 ? c.pitch * .21 : 0, 2.2, dt); const n = s.deck ? Y : groundN(p.x, p.z, 5), F0 = V3(-Math.sin(nh), 0, -Math.cos(nh)); F0.addScaledVector(n, -F0.dot(n)).normalize(); const m = new THREE.Matrix4().makeBasis(V3().crossVectors(F0, n), n, F0.clone().negate()); q.setFromRotationMatrix(m); if (this.rot > .002) q.multiply(new THREE.Quaternion().setFromAxisAngle(X, this.rot));
      v.copy(F0).multiplyScalar(vf); const lift = (.08 + .30 + 4.3 * this.rot) * qd * S / MASS; p.addScaledVector(v, dt); const s2 = this.surface(); p.y = s2.h + GEAR_H + Math.sin(this.rot) * 1.6; this.wheel = vf; this.g = 1; this.onDeck = s2.deck;
      if ((lift > G * 1.02 && this.rot > .05) || (s.deck && !s2.deck)) { this.ground = null; v.addScaledVector(Y, 1.5 + this.rot * 16); p.y = Math.max(p.y, s.h + GEAR_H + .3); this.held = false; this.grace = 1; ev = ev || 'airborne'; }
      else if (!s2.deck && s2.h <= .2) ev = 'crash'; else if (!pave && vf > 62 && Math.abs(n.y) < .985) ev = 'crash';
      return ev;
    }
    if (this.gear && this.agl < 14 && v.y < -2.5 && u.y > .9) acc.y += (-2.5 - v.y) * 1.7; // ground effect cushions the flare
    v.addScaledVector(acc, dt); this.rot = 0; this.wheel = damp(this.wheel || 0, 0, .8, dt); this.grace = Math.max(0, (this.grace || 0) - dt);
    const old = p.y; p.addScaledVector(v, dt); this.agl = p.y - s.h; if (islandHit(p.x, p.y, p.z)) return 'crash'; if (p.y < DECK_Y - .5 && p.y > 0 && onDeck(p.x, p.z)) return 'crash';
    const ht = this.gear ? GEAR_H : 1.1; if (this.agl < ht) {
      const sink = -v.y, flat = u.y > .87, n = s.deck ? Y : groundN(p.x, p.z, 5), vs = -v.dot(n), lim = s.deck ? 13 : 10;
      if (this.gear && flat && vs < lim && n.y > .97 && s.h > .2 && old > s.h) { this.ground = true; this.wheel = V; this.onDeck = s.deck; this.held = false; this.sink = sink; const z = p.z - CARRIER.z; if (s.deck && z > 30) { this.trap = true; const vh = Math.hypot(v.x, v.z); this.trapA = vh * vh / 150; ev = 'trap'; } /* the wire stops the jet in 75 m whatever the throttle */ else ev = this.grace > 0 ? null : 'touchdown'; }
      else return 'crash';
    }
    if (Math.abs(p.x) > 23500 || Math.abs(p.z) > 23500) ev = ev || 'edge';
    return ev;
  }
}
