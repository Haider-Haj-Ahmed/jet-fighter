// Phone controls. Two ways to steer, chosen in the menu:
//   'stick'  an on-screen stick under the left thumb
//   'tilt'   the phone itself is the wheel: lean it left or right to turn, back to climb, forward to dive
// Both feed the same steering point the mouse uses, so the jet flies identically. Everything else is a button.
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
    const press = (id, down, up) => { const e = $(id); let who = null; e.addEventListener('pointerdown', v => { v.preventDefault(); v.stopPropagation(); if (who !== null) return; who = v.pointerId; try { e.setPointerCapture(who); } catch { } e.classList.add('dn'); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(10); down(v); }); const end = v => { if (v.pointerId !== who) return; who = null; e.classList.remove('dn'); up?.(); }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(n, end); this.resets.push(() => { if (who !== null) { who = null; e.classList.remove('dn'); up?.(); } }); };
    this.resets = []; const key = k => () => inp.hit.add(k);
    press('tFire', () => { inp.hit.add('Space'); inp.tFire = true; }, () => { inp.tFire = false; }); press('tGun', () => { inp.tGun = true; }, () => { inp.tGun = false; }); press('tBrk', () => { inp.tBrake = true; }, () => { inp.tBrake = false; });
    press('tWpn', () => { inp.wheel = 1; }); press('tTgt', key('KeyT')); press('tFlr', key('KeyX')); press('tGear', key('KeyG')); press('tView', key('KeyV')); press('tMis', key('KeyC')); press('tPause', key('Escape')); press('tZero', () => this.calibrate());
    // Throttle: slide anywhere along the bar.
    const T = $('tThr'), set = v => { const r = T.getBoundingClientRect(); this.thr = clamp(1 - (v.clientY - r.top - 14) / (r.height - 28)); }; let tid = null; T.addEventListener('pointerdown', v => { v.preventDefault(); v.stopPropagation(); tid = v.pointerId; try { T.setPointerCapture(tid); } catch { } set(v); }); T.addEventListener('pointermove', v => { if (v.pointerId === tid) set(v); }); for (const n of ['pointerup', 'pointercancel']) T.addEventListener(n, v => { if (v.pointerId === tid) tid = null; }); this.resets.push(() => { tid = null; });
    // The stick appears wherever the left thumb lands. Dragging elsewhere on the screen looks around.
    let sid = null, ox = 0, oy = 0, lid = null, lx = 0, ly = 0; const base = $('tStick'), knob = base.firstElementChild, R = 52; this.home = () => { base.style.left = base.style.top = ''; base.classList.remove('dn'); knob.style.transform = ''; };
    const move = v => { let x = (v.clientX - ox) / R, y = (v.clientY - oy) / R; const l = Math.hypot(x, y); if (l > 1) { ox += (x - x / l) * R; oy += (y - y / l) * R; x /= l; y /= l; base.style.left = ox + 'px'; base.style.top = oy + 'px'; } inp.vx = x; inp.vy = y; knob.style.transform = `translate(${x * R * .62}px,${y * R * .62}px)`; };
    this.root.addEventListener('pointerdown', v => { v.preventDefault(); if (this.mode === 'stick' && sid === null && v.clientX < innerWidth * .46 && v.clientY > innerHeight * .28) { sid = v.pointerId; ox = v.clientX; oy = v.clientY; base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('dn'); move(v); } else if (lid === null) { lid = v.pointerId; lx = v.clientX; ly = v.clientY; inp.mouse.look = true; } });
    addEventListener('pointermove', v => { if (v.pointerId === sid) move(v); else if (v.pointerId === lid) { inp.mouse.dx += (v.clientX - lx) * 1.4; inp.mouse.dy += (v.clientY - ly) * 1.4; lx = v.clientX; ly = v.clientY; } });
    const up = v => { if (v.pointerId === sid) { sid = null; inp.vx = inp.vy = 0; this.home(); } else if (v.pointerId === lid) { lid = null; inp.mouse.look = false; } }; addEventListener('pointerup', up); addEventListener('pointercancel', up); this.resets.push(() => { sid = lid = null; inp.mouse.look = false; inp.vx = inp.vy = 0; this.home(); });
    for (const n of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'contextmenu', 'dblclick']) this.root.addEventListener(n, v => v.preventDefault(), { passive: false }); // no zoom, scroll or long-press menus
    addEventListener('deviceorientation', v => { if (v.beta === null || v.gamma === null) return; this.raw = attitude(v.beta, v.gamma, screen.orientation?.angle ?? window.orientation ?? 0); this.last = performance.now(); });
    if (this.on) this.enable(); else addEventListener('pointerdown', v => { if (v.pointerType === 'touch' && !this.on) { this.enable(); this.onenable?.(); } }, true);
  }
  enable() { this.on = this.inp.touch = true; document.documentElement.classList.add('touch'); }
  /** Whatever angle the phone is held at right now becomes straight and level. */
  calibrate() { this.zero = this.raw ? { ...this.raw } : null; this.inp.vx = this.inp.vy = 0; this.onzero?.(); }
  /** Call from a tap: iPhones only allow motion access and full screen then. */
  start(mode) {
    if (!this.on) return; this.mode = mode; this.zero = null; this.started = performance.now(); this.warned = false; this.denied = false; for (const f of this.resets) f(); this.inp.tFire = this.inp.tGun = this.inp.tBrake = false;
    if (mode === 'tilt') { const D = window.DeviceOrientationEvent; if (!D) this.denied = true; else if (D.requestPermission) D.requestPermission().then(r => { this.started = performance.now(); if (r !== 'granted') this.denied = true; }, () => { this.denied = true; }); }
    const el = document.documentElement; try { if (!document.fullscreenElement && el.requestFullscreen) Promise.resolve(el.requestFullscreen({ navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('landscape')).catch(() => { }); } catch { } try { navigator.wakeLock?.request('screen').then(l => { this.wake = l; }, () => { }); } catch { }
  }
  stop() { for (const f of this.resets) f(); this.wake?.release?.().catch?.(() => { }); this.wake = null; }
  update(dt, playing) {
    if (!this.on || !playing) return; const inp = this.inp, now = performance.now();
    if (this.mode === 'tilt') {
      const live = now - this.last < 1500; if (this.denied || (!live && now - this.started > 2500)) { this.mode = 'stick'; inp.vx = inp.vy = 0; if (!this.warned) { this.warned = true; this.onfail?.(this.denied); } }
      else if (this.raw) { if (!this.zero) this.calibrate(); if (this.zero) { const w = v => Math.atan2(Math.sin(v), Math.cos(v)); inp.vx = damp(inp.vx, clamp(w(this.raw.roll - this.zero.roll) / FULL_ROLL, -1, 1), 14, dt); inp.vy = damp(inp.vy, clamp(w(this.raw.pitch - this.zero.pitch) / FULL_PITCH, -1, 1), 14, dt); } }
    }
  }
  /** Keep the buttons in step with the aircraft. */
  draw(f, C, follow, show) {
    this.root.hidden = !show; if (!show) return; const set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; }, cls = (id, c, v) => $(id).classList.toggle(c, !!v); const w = WEAPONS[C.sel];
    set('tWn', w.short); set('tWa', String(C.ammo[C.sel])); set('tFn', String(C.fl)); cls('tFire', 'hot', f.held || C.sel === 0 || C.lock >= 1); cls('tFlr', 'warn', C.inbound); cls('tGear', 'lit', f.gear); cls('tWpn', 'empty', C.ammo[C.sel] === 0); $('tMis').hidden = !(follow || C.mis.some(m => m.own)); cls('tMis', 'lit', follow); $('tStick').hidden = this.mode !== 'stick'; $('tZero').hidden = this.mode !== 'tilt';
    const p = Math.round(f.thr * 100); if (this.shown !== p) { this.shown = p; $('tThr').style.setProperty('--v', f.thr); set('tTv', p > 93 ? 'MAX' : p + '%'); cls('tThr', 'ab', p > 93); }
  }
}
