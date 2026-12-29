// Phone controls. Two ways to steer, chosen in the menu:
//   'stick'  an on-screen stick under the left thumb
//   'tilt'   the phone itself is the wheel: lean it left or right to turn, back to climb, forward to dive
// Both feed the same steering point the mouse uses. Gear, brakes and cruise speed look after themselves, so few buttons are needed.
import { clamp, damp, TOUCH } from './core.js';
import { WEAPONS } from './combat.js';

const $ = id => document.getElementById(id), DEG = Math.PI / 180;
const FULL_ROLL = 21 * DEG, FULL_PITCH = 19 * DEG; // lean that gives full steering
/** Phone attitude seen from the screen, whichever way round it is held: roll like a steering wheel, pitch 0 upright and 90 degrees lying flat. */
export function attitude(beta, gamma, angle) {
  const b = beta * DEG, g = gamma * DEG, a = angle * DEG, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g); // world up in phone axes
  const sx = x * Math.cos(a) - y * Math.sin(a), sy = x * Math.sin(a) + y * Math.cos(a); return { roll: Math.atan2(-sx, Math.hypot(sy, z)), pitch: Math.atan2(z, sy) };
}
export class Touch {
  constructor(inp) {
    this.inp = inp; this.on = TOUCH; this.mode = 'stick'; this.thr = null; this.zero = null; this.last = 0; this.raw = null; this.started = 0; this.root = $('touch');
    this.bst = this.slw = false; this.busy = 0; const press = (id, down, up) => { const e = $(id); let who = null; e.addEventListener('pointerdown', v => { v.preventDefault(); v.stopPropagation(); if (who !== null) return; who = v.pointerId; try { e.setPointerCapture(who); } catch { } e.classList.add('dn'); this.busy = performance.now(); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(10); down(v); }); const end = v => { if (v.pointerId !== who) return; who = null; e.classList.remove('dn'); up?.(); }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, end); this.resets.push(() => { if (who !== null) { who = null; e.classList.remove('dn'); up?.(); } }); };
    this.resets = []; const key = k => () => inp.hit.add(k);
    press('tFire', () => { inp.hit.add('Space'); inp.tFire = true; }, () => { inp.tFire = false; });
    press('tBoost', () => { this.bst = this.tapped = true; }, () => { this.bst = false; }); press('tSlow', () => { this.slw = true; }, () => { this.slw = false; });
    press('tWpn', () => { inp.wheel = 1; }); press('tFlr', key('KeyX')); press('tView', key('KeyV')); press('tMis', key('KeyC')); press('tPause', key('Escape')); press('tZero', () => this.calibrate());
    // Throttle: slide anywhere along the bar.
    const T = $('tThr'), set = v => { const r = T.getBoundingClientRect(); this.thr = clamp(1 - (v.clientY - r.top - 14) / (r.height - 28)); }; let tid = null; T.addEventListener('pointerdown', v => { v.preventDefault(); v.stopPropagation(); tid = v.pointerId; try { T.setPointerCapture(tid); } catch { } set(v); }); T.addEventListener('pointermove', v => { if (v.pointerId === tid) set(v); }); for (const n of ['pointerup', 'pointercancel']) T.addEventListener(n, v => { if (v.pointerId === tid) tid = null; }); this.resets.push(() => { tid = null; });
    // The stick appears wherever the left thumb lands. Dragging elsewhere on the screen looks around.
    let sid = null, ox = 0, oy = 0, lid = null, lx = 0, ly = 0; const base = $('tStick'), knob = base.firstElementChild, R = 58; this.home = () => { base.style.left = base.style.top = ''; base.classList.remove('dn'); knob.style.transform = ''; };
    const move = v => { let x = (v.clientX - ox) / R, y = (v.clientY - oy) / R; const l = Math.hypot(x, y); if (l > 1) { ox += (x - x / l) * R; oy += (y - y / l) * R; x /= l; y /= l; base.style.left = ox + 'px'; base.style.top = oy + 'px'; } inp.vx = x; inp.vy = y; knob.style.transform = `translate(${x * R * .62}px,${y * R * .62}px)`; };
    const taps = new Map(); this.root.addEventListener('pointerdown', v => { v.preventDefault(); this.busy = performance.now(); taps.set(v.pointerId, [v.clientX, v.clientY, performance.now()]); if (this.mode === 'stick' && sid === null && v.clientX < innerWidth * .46 && v.clientY > innerHeight * .28) { sid = v.pointerId; ox = v.clientX; oy = v.clientY; base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('dn'); move(v); } else if (lid === null) { lid = v.pointerId; lx = v.clientX; ly = v.clientY; inp.mouse.look = true; } });
    addEventListener('pointermove', v => { if (v.pointerId === sid) move(v); else if (v.pointerId === lid) { inp.mouse.dx += (v.clientX - lx) * 1.4; inp.mouse.dy += (v.clientY - ly) * 1.4; lx = v.clientX; ly = v.clientY; } });
    const up = v => { const t = taps.get(v.pointerId); taps.delete(v.pointerId); if (t && v.type === 'pointerup' && performance.now() - t[2] < 300 && Math.hypot(v.clientX - t[0], v.clientY - t[1]) < 14) this.ontap?.(v.clientX, v.clientY); if (v.pointerId === sid) { sid = null; inp.vx = inp.vy = 0; this.home(); } else if (v.pointerId === lid) { lid = null; inp.mouse.look = false; } }; addEventListener('pointerup', up); addEventListener('pointercancel', up); this.resets.push(() => { sid = lid = null; inp.mouse.look = false; inp.vx = inp.vy = 0; this.home(); });
    for (const n of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'contextmenu', 'dblclick']) this.root.addEventListener(n, v => v.preventDefault(), { passive: false }); // no zoom, scroll or long-press menus
    addEventListener('deviceorientation', v => { if (v.beta === null || v.gamma === null) return; this.raw = attitude(v.beta, v.gamma, screen.orientation?.angle ?? window.orientation ?? 0); this.last = performance.now(); });
    if (this.on) this.enable(); else addEventListener('pointerdown', v => { if (v.pointerType === 'touch' && !this.on) { this.enable(); this.onenable?.(); } }, true);
  }
  enable() { this.on = this.inp.touch = true; document.documentElement.classList.add('touch'); }
  /** Whatever angle the phone is held at right now becomes straight and level. */
  calibrate() { this.zero = this.raw ? { ...this.raw } : null; this.inp.vx = this.inp.vy = 0; this.onzero?.(); }
  /** Call from a tap: iPhones only allow motion access and full screen then. */
  start(mode) {
    if (!this.on) return; this.mode = mode; this.zero = null; this.started = performance.now(); this.warned = false; this.denied = false; for (const f of this.resets) f(); this.inp.tFire = false;
    if (mode === 'tilt') { const D = window.DeviceOrientationEvent; if (!D) this.denied = true; else if (D.requestPermission) D.requestPermission().then(r => { this.started = performance.now(); if (r !== 'granted') this.denied = true; }, () => { this.denied = true; }); }
    const el = document.documentElement; try { if (!document.fullscreenElement && el.requestFullscreen) Promise.resolve(el.requestFullscreen({ navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('landscape')).catch(() => { }); } catch { } try { navigator.wakeLock?.request('screen').then(l => { this.wake = l; }, () => { }); } catch { }
  }
  stop() { for (const f of this.resets) f(); this.wake?.release?.().catch?.(() => { }); this.wake = null; }
  update(dt, playing) {
    if (!this.on || !playing) return; const inp = this.inp, now = performance.now();
    if (this.mode === 'tilt') {
      const live = now - this.last < 1500; if (!live && (this.denied || now - this.started > 2500)) { this.mode = 'stick'; inp.vx = inp.vy = 0; if (!this.warned) { this.warned = true; this.onfail?.(this.denied); } }
      else if (this.raw) { if (!this.zero) this.calibrate(); if (this.zero) { const w = v => Math.atan2(Math.sin(v), Math.cos(v)); inp.vx = damp(inp.vx, clamp(w(this.raw.roll - this.zero.roll) / FULL_ROLL, -1, 1), 14, dt); inp.vy = damp(inp.vy, clamp(w(this.raw.pitch - this.zero.pitch) / FULL_PITCH, -1, 1), 14, dt); } }
    }
  }
  /** Forget the last flight. Called whenever the jet is put somewhere new. */
  fresh(f) { this.wasG = !!f.ground; this.go = this.tapped = false; this.approach = false; this.armed = !f.ground; }
  /**
   * The chores a phone player should not need buttons for: landing gear, wheel brakes and, in stick mode, the throttle.
   * near: a runway or the carrier is close. Returns whether the brakes are on.
   */
  pilot(f, near) {
    const V = f.v.length(), g = !!f.ground, stick = this.mode === 'stick', agl = f.agl ?? 999; let brake = false; if (g !== this.wasG) { this.wasG = g; if (g) this.go = false; else { this.armed = false; this.approach = false; } }
    if (g) { if (stick) { if (this.bst || this.tapped || f.cat > 0) this.go = true; this.tapped = false; if (this.slw) this.go = false; f.thr = this.go ? 1 : 0; } return f.thr < .15 && !f.held; }
    this.tapped = false; if (V > 145) this.armed = true;
    if (f.gear) { if (this.approach ? this.bst || V > 145 : agl > 12 && f.v.y > 0) { f.gear = false; if (this.approach) this.go = true; this.approach = false; this.armed = V > 145; } }
    else if (this.armed && near && agl < 380 && V < 125 && !this.bst) { f.gear = true; this.approach = true; }
    if (!stick) return f.thr < .06 && V > 100;
    if (this.bst || (this.go && V < 150)) { f.thr = 1; return false; } this.go = false;
    const want = this.approach ? 80 : this.slw ? (near && agl < 380 ? 95 : 125) : 0; if (want) { f.thr = clamp(.32 + (want - V) * .04, .08, .9); brake = V > want + 18; } else f.thr = V < 140 ? .92 : .75; return brake;
  }
  /** Keep the buttons in step with the aircraft. */
  draw(f, C, follow, show) {
    this.root.hidden = !show; if (!show) return; const set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; }, cls = (id, c, v) => $(id).classList.toggle(c, !!v), hide = (id, v) => { const e = $(id); if (e.hidden !== v) e.hidden = v; }, tilt = this.mode === 'tilt', now = performance.now(); const w = WEAPONS[C.sel];
    if (this.icon !== w.id) { this.icon = w.id; $('tWi').setAttribute('href', '#i-' + w.id); $('tWpn').setAttribute('aria-label', 'Change weapon, now ' + w.name); } set('tWa', String(C.ammo[C.sel])); set('tFn', String(C.fl)); cls('tWpn', 'empty', C.ammo[C.sel] === 0);
    const ready = C.ammo[C.sel] > 0 && (f.held || f.dead || C.sel === 0 || C.sel === 2 || C.lock >= 1); cls('tFire', 'hot', ready); set('tFire', f.held ? 'LAUNCH' : f.dead ? 'AGAIN' : 'FIRE'); cls('tFire', 'long', f.held || f.dead);
    if (C.inbound) this.danger = now; hide('tFlr', !(now - (this.danger ?? -1e9) < 1500) || f.dead); hide('tMis', f.dead || !(follow || C.mis.some(m => m.own))); cls('tMis', 'lit', follow); cls('tBoost', 'lit', f.ground ? this.go : f.ab); cls('tBoost', 'pulse', f.ground && !this.go && !f.dead);
    hide('tStick', tilt); hide('tBoost', tilt); hide('tSlow', tilt); hide('tThr', !tilt); hide('tZero', !tilt); this.root.classList.toggle('tilt', tilt); this.root.classList.toggle('idle', now - this.busy > 3500);
    const p = Math.round(f.thr * 100); if (this.shown !== p) { this.shown = p; $('tThr').style.setProperty('--v', f.thr); set('tTv', p > 93 ? 'MAX' : p + '%'); cls('tThr', 'ab', p > 93); }
  }
}
