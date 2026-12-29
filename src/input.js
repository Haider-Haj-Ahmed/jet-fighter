// Keyboard, mouse and gamepad, merged into one control state.
import { clamp, damp } from './core.js';
export class Input {
  constructor(el) {
    this.k = {}; this.hit = new Set(); this.p = 0; this.r = 0; this.y = 0; this.mouse = { x: 0, y: 0, l: false, look: false, dx: 0, dy: 0 }; this.stick = false; this.invert = false; this.sens = 1; this.wheel = 0; this.pad = {}; this.el = el; this.locked = false; this.ax = 0; this.ay = 0; this.vx = 0; this.vy = 0; this.touch = this.tFire = this.tGun = this.tBrake = false; document.documentElement.addEventListener('mouseleave', () => { if (this.touch) return; this.vx = this.vy = 0; });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked) this.onunlock?.(); });
    const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'radio';
    addEventListener('keydown', e => { if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return; if (this.active && /^(Space|Arrow|Tab|Key|Digit|Shift|Enter)/.test(e.code)) e.preventDefault(); if (!e.repeat) this.hit.add(e.code); this.k[e.code] = true; }); addEventListener('keyup', e => { this.k[e.code] = false; });
    addEventListener('blur', () => { this.k = {}; this.mouse.l = this.mouse.look = false; this.onblur?.(); });
    el.addEventListener('mousedown', e => { if (this.touch) return; if (this.active && this.stick && !this.locked) this.capture(); if (e.button === 0) this.mouse.l = true; if (e.button === 2) this.mouse.look = true; }); addEventListener('mouseup', e => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.look = false; }); el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (this.touch) return; this.mouse.x = e.clientX / innerWidth * 2 - 1; this.mouse.y = e.clientY / innerHeight * 2 - 1; if (this.mouse.look) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } else if (this.locked) { this.ax += e.movementX; this.ay += e.movementY; } else { const r = Math.min(innerWidth, innerHeight) * .38; this.vx = clamp(this.vx + e.movementX / r, -1, 1); this.vy = clamp(this.vy + e.movementY / r, -1, 1); } }); el.addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }
  /** Hide the pointer and keep it inside the game, so the mouse can turn without limit. Browsers may refuse. */
  capture() { if (this.touch) return; try { const p = this.el.requestPointerLock?.(); p?.catch?.(() => { }); } catch { } }
  release() { if (document.pointerLockElement) document.exitPointerLock(); }
  /** Mouse movement since the last frame, in radians. Without capture it acts as a joystick: a dot on screen moves off centre and sets the turn rate. */
  aim(dt) {
    let x = this.ax * .0022, y = this.ay * .0022; this.ax = this.ay = 0; const dz = v => Math.abs(v) < .1 ? 0 : (v - Math.sign(v) * .1) / .9; if (!this.locked && (this.touch || !this.mouse.look)) { x = dz(this.vx) * .85 * dt; y = dz(this.vy) * .7 * dt; }
    return { x: x * this.sens, y: (this.invert ? -y : y) * this.sens };
  }
  once(c) { const h = this.hit.has(c); this.hit.delete(c); return h; }
  poll(dt) {
    const k = this.k, ax = (a, b, c, d) => (k[a] || k[b] ? 1 : 0) - (k[c] || k[d] ? 1 : 0); let p = ax('KeyS', 'ArrowDown', 'KeyW', 'ArrowUp'), r = ax('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft'), y = ax('KeyE', 'KeyE', 'KeyQ', 'KeyQ'), direct = false;
    if (this.invert) p = -p; const dz = (v, z) => Math.abs(v) < z ? 0 : (v - Math.sign(v) * z) / (1 - z);
    let thr = (k.ShiftLeft || k.ShiftRight ? 1 : 0) - (k.KeyZ || k.KeyF ? 1 : 0), fire = !!k.Space, gun = this.mouse.l; const g = [...(navigator.getGamepads?.() || [])].find(q => q && q.connected);
    if (g) { const a = g.axes, b = g.buttons.map(q => q.value), P = this.pad, e = (i, c) => { if (b[i] > .5 && !(P[i] > .5)) this.hit.add(c); }; const gr = dz(a[0] || 0, .12), gp = dz(a[1] || 0, .12); if (gr || gp) { r = gr; p = this.invert ? -gp : gp; direct = true; } y = y || dz(a[2] || 0, .2); thr = thr || (b[7] || 0) - (b[6] || 0); gun = gun || b[5] > .5; fire = fire || b[0] > .5; e(0, 'Space'); e(1, 'KeyX'); e(2, 'KeyC'); e(3, 'KeyV'); e(4, 'KeyT'); e(12, 'KeyG'); e(9, 'Escape'); this.pad = b; }
    const manual = !!(p || r); const q = direct ? 14 : 5.5; this.p = damp(this.p, p, p === 0 ? 11 : q, dt); this.r = damp(this.r, r, r === 0 ? 12 : q * 1.2, dt); this.y = damp(this.y, y, 6, dt); const c = v => Math.abs(v) < .012 ? 0 : v; return { pitch: c(this.p), roll: c(this.r), yaw: c(this.y), manual, thr, fire: fire || this.tFire, gun: gun || this.tGun, brake: !!k.KeyB || this.tBrake };
  }
}
